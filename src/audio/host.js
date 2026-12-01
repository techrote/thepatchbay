import { normalizePatch } from "../engine/patch.js";

/** Owns browser resources and serializes transport intent across asynchronous initialization. */
export class AudioHost {
  constructor({
    onState = () => {},
    onMeter = () => {},
    onError = () => {},
  } = {}) {
    this.onState = onState;
    this.onMeter = onMeter;
    this.onError = onError;
    this.context = null;
    this.node = null;
    this.master = null;
    this.volume = 0.7;
    this.playing = false;
    this.desiredPlaying = false;
    this.patch = null;
    this.request = 0;
    this.generation = 0;
    this.initializing = null;
    this.disposed = false;
    this.pending = new Map();
    this.worker = null;
    this.renders = new Map();
  }

  state() {
    this.onState({
      playing: this.playing,
      sampleRate: this.context?.sampleRate ?? 48000,
      frame: 0,
      bpm: this.patch?.transport.bpm ?? 110,
    });
  }

  cancelLoads() {
    // Superseding a transport operation is normal, not an audio error.
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.resolve({ cancelled: true });
    }
    this.pending.clear();
  }

  async initialize() {
    if (this.disposed) throw new Error("Audio host has been disposed.");
    if (this.node && this.context?.state !== "closed") return;
    if (this.initializing) return this.initializing;
    const operation = this.initializeResources();
    this.initializing = operation;
    try {
      await operation;
    } finally {
      if (this.initializing === operation) this.initializing = null;
    }
  }

  async initializeResources() {
    const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!Context)
      throw new Error(
        "This browser does not support Web Audio. Use a current Firefox, Chrome, Edge or Safari.",
      );
    if (!globalThis.isSecureContext)
      throw new Error(
        "Live audio requires localhost or HTTPS. Launch with npm start.",
      );
    const previous = this.context;
    this.node?.disconnect();
    this.master?.disconnect();
    this.node = this.master = null;
    if (previous && previous.state !== "closed") await previous.close();
    if (this.disposed) throw new Error("Audio host has been disposed.");
    const context = new Context({ latencyHint: "interactive" });
    this.context = context;
    let node = null,
      master = null,
      startupTimer;
    try {
      if (!context.audioWorklet)
        throw new Error(
          "AudioWorklet is unavailable. Open PATCHBAY at localhost or over HTTPS.",
        );
      // Resume is invoked while a Play gesture is still on the stack when possible.
      const resume = this.desiredPlaying ? context.resume() : Promise.resolve();
      await Promise.race([
        Promise.all([
          resume,
          context.audioWorklet.addModule(
            new URL("./processor.js", import.meta.url),
          ),
        ]),
        new Promise((_, reject) => {
          startupTimer = setTimeout(
            () =>
              reject(
                new Error(
                  "Audio initialization did not complete within 10 seconds. Check the browser audio permission and output device, then press Play to retry.",
                ),
              ),
            10000,
          );
        }),
      ]);
      if (this.disposed || this.context !== context)
        throw new Error("Audio initialization was cancelled.");
      node = new AudioWorkletNode(context, "patchbay-engine", {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [2],
      });
      master = context.createGain();
      master.gain.value = this.volume;
      node.connect(master).connect(context.destination);
      this.node = node;
      this.master = master;
      node.port.onmessage = ({ data }) => {
        if (this.node !== node || this.disposed) return;
        if (data.type === "ready") {
          const pending = this.pending.get(data.requestId);
          if (pending) {
            clearTimeout(pending.timer);
            this.pending.delete(data.requestId);
            pending.resolve(data);
          }
        } else if (data.type === "meter") {
          // Ignore messages queued before Stop, an engine replacement, or a failed processor.
          if (this.playing && data.generation === this.generation)
            this.onMeter(data);
        } else if (data.type === "error") {
          const pending = this.pending.get(data.requestId);
          if (pending) {
            clearTimeout(pending.timer);
            this.pending.delete(data.requestId);
            pending.reject(new Error(data.message));
          } else if (data.generation === this.generation) {
            if (data.fatal) {
              this.playing = this.desiredPlaying = false;
              this.state();
            }
            this.onError(data.message);
          }
        }
      };
      node.onprocessorerror = () => {
        if (this.node !== node) return;
        this.playing = this.desiredPlaying = false;
        this.cancelLoads();
        node.disconnect();
        master.disconnect();
        this.node = this.master = null;
        this.onError(
          "The audio processor stopped. Restart playback to rebuild the engine.",
        );
        this.state();
      };
    } catch (error) {
      node?.disconnect();
      master?.disconnect();
      if (context.state !== "closed") await context.close().catch(() => {});
      if (this.context === context) {
        this.context = null;
        this.node = this.master = null;
      }
      throw error;
    } finally {
      clearTimeout(startupTimer);
    }
  }

  async sendPatch(patch, playing, generation) {
    const requestId = ++this.request,
      node = this.node;
    if (!node) throw new Error("Audio processor is unavailable.");
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId);
        reject(new Error("Audio engine did not respond within 10 seconds."));
      }, 10000);
      this.pending.set(requestId, { resolve, reject, timer });
      try {
        node.port.postMessage({
          type: "load",
          patch,
          playing,
          requestId,
          generation,
        });
      } catch (error) {
        clearTimeout(timer);
        this.pending.delete(requestId);
        reject(error);
      }
    });
  }

  async apply(document, playing) {
    if (this.disposed) throw new Error("Audio host has been disposed.");
    const patch = normalizePatch(document),
      generation = ++this.generation;
    this.patch = patch;
    this.desiredPlaying = playing;
    this.cancelLoads();
    try {
      if (playing || this.initializing) await this.initialize();
      if (generation !== this.generation || this.disposed) return false;
      if (playing) await this.context.resume();
      if (generation !== this.generation || this.disposed) return false;
      if (this.node) {
        const result = await this.sendPatch(patch, playing, generation);
        if (result.cancelled || generation !== this.generation || this.disposed)
          return false;
      }
      this.playing = playing;
      this.state();
      return true;
    } catch (error) {
      if (generation !== this.generation || this.disposed) return false;
      this.playing = this.desiredPlaying = false;
      this.node?.port.postMessage({ type: "stop", generation });
      this.state();
      throw error;
    }
  }

  play(document) {
    return this.apply(document, true);
  }
  loadPatch(document) {
    return this.apply(document, this.desiredPlaying);
  }
  stop() {
    this.generation++;
    this.cancelLoads();
    this.node?.port.postMessage({ type: "stop", generation: this.generation });
    this.playing = this.desiredPlaying = false;
    this.state();
    this.onMeter({
      peak: 0,
      rms: 0,
      left: 0,
      right: 0,
      waveform: [],
      load: null,
      frame: 0,
      events: 0,
    });
  }
  setParam(nodeId, name, value) {
    this.node?.port.postMessage({
      type: "param",
      nodeId,
      name,
      value,
      generation: this.generation,
    });
    const node = this.patch?.nodes.find((n) => n.id === nodeId);
    if (node) node.params[name] = value;
  }
  setBpm(value) {
    this.node?.port.postMessage({
      type: "bpm",
      value,
      generation: this.generation,
    });
    if (this.patch) this.patch.transport.bpm = value;
  }
  setMaster(value) {
    this.volume = Math.min(1, Math.max(0, Number(value) || 0));
    if (this.master)
      this.master.gain.setTargetAtTime(
        this.volume,
        this.context.currentTime,
        0.012,
      );
  }

  async render(document, options = {}) {
    if (this.disposed) throw new Error("Audio host has been disposed.");
    const patch = normalizePatch(document);
    if ((options.duration ?? 10) > 120)
      throw new Error(
        "Browser renders are limited to 120 seconds. Use the CLI for longer renders.",
      );
    if (this.renders.size) throw new Error("A render is already in progress.");
    if (!this.worker) {
      const worker = new Worker(
        new URL("./render-worker.js", import.meta.url),
        { type: "module" },
      );
      this.worker = worker;
      worker.onmessage = ({ data }) => {
        if (this.worker !== worker) return;
        const pending = this.renders.get(data.id);
        if (!pending) return;
        this.renders.delete(data.id);
        if (data.error) pending.reject(new Error(data.error));
        else
          pending.resolve({
            blob: new Blob([data.buffer], { type: "audio/wav" }),
            analysis: data.analysis,
            stats: data.stats,
          });
      };
      worker.onerror = (event) => {
        if (this.worker !== worker) return;
        for (const pending of this.renders.values())
          pending.reject(
            new Error(event.message || "Offline render worker failed."),
          );
        this.renders.clear();
        worker.terminate();
        this.worker = null;
      };
    }
    const id = ++this.request;
    return new Promise((resolve, reject) => {
      this.renders.set(id, { resolve, reject });
      try {
        this.worker.postMessage({ id, patch, options });
      } catch (error) {
        this.renders.delete(id);
        reject(error);
      }
    });
  }

  async dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.stop();
    this.worker?.terminate();
    this.worker = null;
    for (const pending of this.renders.values())
      pending.reject(new Error("Audio host disposed."));
    this.renders.clear();
    this.node?.disconnect();
    this.node = null;
    this.master?.disconnect();
    this.master = null;
    const context = this.context;
    this.context = null;
    if (context && context.state !== "closed") await context.close();
  }
}
