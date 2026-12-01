import { GraphEngine } from "../engine/runtime.js";

export class PatchbayProcessor extends AudioWorkletProcessor {
  constructor(options = {}) {
    super();
    this.engine = null;
    this.previous = null;
    this.playing = false;
    this.fade = 0;
    this.stopping = 0;
    this.blocks = 0;
    this.generation = 0;
    this.reportedErrors = new Set();
    this.size = 128;
    this.oldLeft = new Float32Array(this.size);
    this.oldRight = new Float32Array(this.size);
    this.port.onmessage = ({ data }) => {
      try {
        if (data.type === "load") {
          if (
            Number.isInteger(data.generation) &&
            data.generation < this.generation
          ) {
            this.port.postMessage({
              type: "ready",
              requestId: data.requestId,
              cancelled: true,
            });
            return;
          }
          const next = new GraphEngine(data.patch, {
            sampleRate,
            blockSize: this.size,
          });
          this.previous = this.playing ? this.engine : null;
          this.engine = next;
          this.reportedErrors.clear();
          this.blocks = 0;
          this.generation = data.generation ?? this.generation + 1;
          this.fade = Math.round(sampleRate * 0.015);
          this.fadeLength = this.fade;
          this.playing = Boolean(data.playing);
          this.stopping = 0;
          if (!this.playing) this.previous = null;
          this.port.postMessage({
            type: "ready",
            requestId: data.requestId,
            generation: this.generation,
            sampleRate,
            playing: this.playing,
          });
        } else if (data.type === "stop") {
          if (
            Number.isInteger(data.generation) &&
            data.generation < this.generation
          )
            return;
          this.generation = data.generation ?? this.generation + 1;
          if (this.playing && !this.stopping) {
            this.stopping = Math.round(sampleRate * 0.012);
            this.stopLength = this.stopping;
          }
        } else if (
          data.generation === undefined ||
          data.generation === this.generation
        ) {
          if (data.type === "param")
            this.engine?.setParam(data.nodeId, data.name, data.value);
          else if (data.type === "bpm") this.engine?.setBpm(data.value);
        }
      } catch (error) {
        this.report(error.message, data.requestId, false, data.generation);
      }
    };
    // Optional constructor patch uses the same validated load path for offline contexts.
    if (options.processorOptions?.patch)
      this.port.onmessage({
        data: {
          type: "load",
          patch: options.processorOptions.patch,
          playing: options.processorOptions.playing ?? true,
          generation: options.processorOptions.generation ?? 1,
          requestId: options.processorOptions.requestId ?? 0,
        },
      });
  }

  report(message, requestId, fatal = false, generation = this.generation) {
    const text = String(message).slice(0, 1000),
      key = `${fatal}:${text}`;
    if (requestId === undefined) {
      if (this.reportedErrors.has(key) || this.reportedErrors.size >= 32)
        return;
      this.reportedErrors.add(key);
    }
    this.port.postMessage({
      type: "error",
      message: text,
      requestId,
      generation,
      fatal,
    });
  }

  process(inputs, outputs) {
    const output = outputs[0];
    if (!output?.length) return true;
    const left = output[0],
      right = output[1] ?? output[0];
    if (!this.engine || !this.playing) {
      left.fill(0);
      right.fill(0);
      return true;
    }
    try {
      if (left.length !== this.size) {
        this.size = left.length;
        this.engine = new GraphEngine(this.engine.patch, {
          sampleRate,
          blockSize: this.size,
        });
        this.previous = null;
        this.oldLeft = new Float32Array(this.size);
        this.oldRight = new Float32Array(this.size);
        this.fade = Math.round(sampleRate * 0.015);
        this.fadeLength = this.fade;
      }
      const start =
        typeof performance !== "undefined" ? performance.now() : null;
      this.engine.process(left, right);
      if (this.previous && this.fade > 0)
        this.previous.process(this.oldLeft, this.oldRight);
      for (let i = 0; i < left.length; i++) {
        if (this.fade > 0) {
          const gain = 1 - this.fade / this.fadeLength;
          left[i] =
            left[i] * gain + (this.previous ? this.oldLeft[i] * (1 - gain) : 0);
          right[i] =
            right[i] * gain +
            (this.previous ? this.oldRight[i] * (1 - gain) : 0);
          this.fade--;
        }
        if (this.stopping > 0) {
          const gain = this.stopping / this.stopLength;
          left[i] *= gain;
          right[i] *= gain;
          if (!--this.stopping) {
            this.playing = false;
            this.previous = null;
            left.fill(0, i + 1);
            right.fill(0, i + 1);
            break;
          }
        }
      }
      if (!this.fade) this.previous = null;
      const load =
        start === null
          ? null
          : (performance.now() - start) / ((left.length / sampleRate) * 1000);
      if (
        this.playing &&
        ++this.blocks >=
          Math.max(1, Math.floor(sampleRate / (left.length * 20)))
      ) {
        this.blocks = 0;
        let sum = 0,
          lpeak = 0,
          rpeak = 0;
        for (let i = 0; i < left.length; i++) {
          lpeak = Math.max(lpeak, Math.abs(left[i]));
          rpeak = Math.max(rpeak, Math.abs(right[i]));
          sum += (left[i] ** 2 + right[i] ** 2) * 0.5;
        }
        this.port.postMessage({
          type: "meter",
          generation: this.generation,
          peak: Math.max(lpeak, rpeak),
          rms: Math.sqrt(sum / left.length),
          left: lpeak,
          right: rpeak,
          waveform: Array.from(left),
          load,
          frame: this.engine.frame,
          events: this.engine.stats.events,
          stats: this.engine.stats,
        });
      }
      if (this.engine.stats.lastError) this.report(this.engine.stats.lastError);
    } catch (error) {
      left.fill(0);
      right.fill(0);
      this.playing = false;
      this.previous = null;
      this.report(error.message, undefined, true);
    }
    return true;
  }
}
registerProcessor("patchbay-engine", PatchbayProcessor);
