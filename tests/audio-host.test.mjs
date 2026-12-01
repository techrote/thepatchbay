import test from "node:test";
import assert from "node:assert/strict";
import { AudioHost } from "../src/audio/host.js";
import { createEmptyPatch, makeNode } from "../src/engine/patch.js";

const deferred = () => {
  let resolve, reject;
  const promise = new Promise((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
};
const tick = () => new Promise((resolve) => setImmediate(resolve));
function patch(name = "test") {
  const p = createEmptyPatch();
  p.metadata.name = name;
  return p;
}
function browser(t, options = {}) {
  const contexts = [],
    nodes = [],
    states = [],
    meters = [],
    errors = [];
  const original = Object.fromEntries(
    ["AudioContext", "AudioWorkletNode", "isSecureContext"].map((key) => [
      key,
      Object.getOwnPropertyDescriptor(globalThis, key),
    ]),
  );
  class Context {
    constructor() {
      this.state = "suspended";
      this.sampleRate = 48000;
      this.currentTime = 0;
      this.destination = {};
      this.closed = 0;
      contexts.push(this);
      this.audioWorklet = options.noWorklet
        ? null
        : { addModule: () => options.module?.promise ?? Promise.resolve() };
    }
    resume() {
      this.state = "running";
      return options.resume?.promise ?? Promise.resolve();
    }
    close() {
      this.closed++;
      this.state = "closed";
      return Promise.resolve();
    }
    createGain() {
      return {
        gain: { value: 1, setTargetAtTime() {} },
        connect: (destination) => destination,
        disconnect() {},
      };
    }
  }
  class Node {
    constructor(context) {
      this.context = context;
      this.disconnected = false;
      nodes.push(this);
      this.port = {
        messages: [],
        onmessage: null,
        postMessage: (message) => {
          this.port.messages.push(structuredClone(message));
          if (message.type === "load" && options.autoAck !== false)
            queueMicrotask(() => this.ack(message));
        },
      };
    }
    ack(message) {
      this.port.onmessage?.({
        data: {
          type: "ready",
          requestId: message.requestId,
          generation: message.generation,
          playing: message.playing,
        },
      });
    }
    message(data) {
      this.port.onmessage?.({ data });
    }
    connect(destination) {
      return destination;
    }
    disconnect() {
      this.disconnected = true;
    }
  }
  Object.assign(globalThis, {
    AudioContext: Context,
    AudioWorkletNode: Node,
    isSecureContext: true,
  });
  const host = new AudioHost({
    onState: (s) => states.push(s),
    onMeter: (m) => meters.push(m),
    onError: (e) => errors.push(e),
  });
  t.after(async () => {
    await host.dispose();
    for (const [key, descriptor] of Object.entries(original))
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
  });
  return { host, contexts, nodes, states, meters, errors };
}

test("concurrent Play requests share initialization and only latest patch starts", async (t) => {
  const module = deferred(),
    b = browser(t, { module });
  const first = b.host.play(patch("first")),
    second = b.host.play(patch("second"));
  module.resolve();
  assert.equal(await first, false);
  assert.equal(await second, true);
  assert.equal(b.contexts.length, 1);
  assert.equal(b.nodes.length, 1);
  const loads = b.nodes[0].port.messages.filter((m) => m.type === "load");
  assert.equal(loads.length, 1);
  assert.equal(loads[0].patch.metadata.name, "second");
  assert.equal(b.host.playing, true);
});

test("Stop during initialization cannot be undone by a late module response", async (t) => {
  const module = deferred(),
    b = browser(t, { module }),
    playing = b.host.play(patch());
  b.host.stop();
  module.resolve();
  assert.equal(await playing, false);
  assert.equal(b.host.playing, false);
  assert.equal(b.host.desiredPlaying, false);
  assert.equal(
    b.nodes[0].port.messages.filter((m) => m.type === "load").length,
    0,
  );
  assert.ok(b.states.every((s) => s.playing === false));
});

test("Stop during pending load cancels acknowledgement and rejects stale telemetry", async (t) => {
  const b = browser(t, { autoAck: false }),
    playing = b.host.play(patch());
  await tick();
  const node = b.nodes[0],
    load = node.port.messages.find((m) => m.type === "load");
  assert.ok(load);
  b.host.stop();
  node.ack(load);
  node.message({ type: "meter", generation: load.generation, peak: 0.9 });
  assert.equal(await playing, false);
  assert.equal(b.host.playing, false);
  assert.equal(b.meters.length, 1);
  assert.equal(b.meters[0].peak, 0);
  assert.equal(b.host.pending.size, 0);
});

test("loading a new patch while Play initializes preserves the latest playback intent", async (t) => {
  const module = deferred(),
    b = browser(t, { module }),
    playing = b.host.play(patch("old")),
    loading = b.host.loadPatch(patch("new"));
  module.resolve();
  assert.equal(await playing, false);
  assert.equal(await loading, true);
  assert.equal(b.host.playing, true);
  assert.equal(b.host.patch.metadata.name, "new");
  assert.equal(
    b.nodes[0].port.messages.find((m) => m.type === "load").playing,
    true,
  );
});

test("newer graph load wins even when older acknowledgement arrives late", async (t) => {
  const b = browser(t, { autoAck: false });
  const a = b.host.play(patch("old"));
  await tick();
  const old = b.nodes[0].port.messages.find((m) => m.type === "load");
  const latest = b.host.loadPatch(patch("latest"));
  await tick();
  const loads = b.nodes[0].port.messages.filter((m) => m.type === "load");
  b.nodes[0].ack(loads[1]);
  b.nodes[0].ack(old);
  assert.equal(await a, false);
  assert.equal(await latest, true);
  assert.equal(b.host.patch.metadata.name, "latest");
});

test("module initialization failure closes resources and permits retry", async (t) => {
  const module = deferred(),
    options = { module },
    b = browser(t, options),
    playing = b.host.play(patch());
  module.reject(new Error("module rejected"));
  await assert.rejects(playing, /module rejected/);
  assert.equal(b.contexts[0].state, "closed");
  assert.equal(b.host.context, null);
  assert.equal(b.host.node, null);
  assert.equal(b.host.initializing, null);
  options.module = null;
  await b.host.play(patch());
  assert.equal(b.contexts.length, 2);
  assert.equal(b.host.playing, true);
});

test("a stalled audio resume times out, closes resources and permits a fresh Play", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const resume = deferred(),
    options = { resume },
    b = browser(t, options),
    playing = b.host.play(patch("stalled")),
    rejected = assert.rejects(playing, /Audio initialization.*10 seconds/);
  t.mock.timers.tick(9999);
  await tick();
  assert.equal(b.contexts[0].closed, 0);
  assert.equal(b.host.playing, false);
  t.mock.timers.tick(1);
  await rejected;
  assert.equal(b.contexts[0].state, "closed");
  assert.equal(b.host.context, null);
  assert.equal(b.host.node, null);
  assert.equal(b.host.initializing, null);
  assert.equal(b.host.desiredPlaying, false);
  options.resume = null;
  assert.equal(await b.host.play(patch("recovered")), true);
  const current = b.host.context;
  resume.resolve();
  await tick();
  assert.equal(b.host.context, current);
  assert.equal(b.contexts.length, 2);
  assert.equal(b.nodes.length, 1);
  assert.equal(b.host.patch.metadata.name, "recovered");
  assert.equal(b.host.playing, true);
});

test("disposal during initialization prevents resurrection and rejects later use", async (t) => {
  const module = deferred(),
    b = browser(t, { module }),
    playing = b.host.play(patch());
  await b.host.dispose();
  module.resolve();
  assert.equal(await playing, false);
  assert.equal(b.nodes.length, 0);
  assert.equal(b.host.context, null);
  assert.equal(b.contexts[0].state, "closed");
  await assert.rejects(b.host.play(patch()), /disposed/);
});

test("fatal processor error stops state and next Play builds new resources", async (t) => {
  const b = browser(t);
  await b.host.play(patch());
  const old = b.nodes[0];
  old.onprocessorerror();
  assert.equal(b.host.playing, false);
  assert.equal(old.disconnected, true);
  assert.equal(b.host.node, null);
  assert.equal(b.errors.length, 1);
  await b.host.play(patch());
  assert.equal(b.nodes.length, 2);
  assert.equal(b.contexts[0].state, "closed");
  assert.equal(b.host.playing, true);
});

test("meter callbacks accept only current running generation", async (t) => {
  const b = browser(t);
  await b.host.play(patch());
  const node = b.nodes[0],
    generation = b.host.generation;
  node.message({ type: "meter", generation: generation - 1, peak: 0.1 });
  node.message({ type: "meter", generation, peak: 0.2 });
  assert.equal(b.meters.length, 1);
  assert.equal(b.meters[0].peak, 0.2);
  b.host.stop();
  node.message({ type: "meter", generation, peak: 0.9 });
  assert.equal(b.meters.length, 2);
  assert.equal(b.meters[1].peak, 0);
});

// Worklet state machine tests use its actual implementation with only the browser shell mocked.
globalThis.sampleRate = 48000;
globalThis.AudioWorkletProcessor = class {
  constructor() {
    this.messages = [];
    this.port = {
      onmessage: null,
      postMessage: (data) => this.messages.push(structuredClone(data)),
    };
  }
};
globalThis.registerProcessor = () => {};
const { PatchbayProcessor } = await import("../src/audio/processor.js");
const { GraphEngine } = await import("../src/engine/runtime.js");
function tone(frequency = 220) {
  const p = patch("Tone");
  const osc = makeNode("oscillator", "osc");
  osc.params.frequency = frequency;
  osc.params.wave = "sine";
  p.nodes.unshift(osc);
  p.connections.push({
    id: "c1",
    from: { node: "osc", port: "out" },
    to: { node: "output", port: "in" },
    gain: 1,
  });
  return p;
}
const message = (processor, data) => processor.port.onmessage({ data });
const block = (processor) => {
  const output = [new Float32Array(128), new Float32Array(128)];
  processor.process([], [output]);
  return output;
};

test("actual worklet fade-in converges to the same engine PCM after 15 ms", () => {
  const p = tone(),
    processor = new PatchbayProcessor(),
    engine = new GraphEngine(p, { sampleRate: 48000, blockSize: 128 });
  message(processor, {
    type: "load",
    patch: p,
    playing: true,
    requestId: 1,
    generation: 1,
  });
  const left = new Float32Array(128),
    right = new Float32Array(128);
  let frame = 0;
  for (let b = 0; b < 12; b++) {
    const result = block(processor);
    engine.process(left, right);
    for (let i = 0; i < 128; i++) {
      if (frame + i >= 720) {
        assert.equal(result[0][i], left[i]);
        assert.equal(result[1][i], right[i]);
      } else
        assert.ok(
          Math.abs(result[0][i] - (left[i] * (frame + i)) / 720) < 1e-7,
        );
    }
    frame += 128;
  }
  assert.equal(processor.previous, null);
});

test("worklet Stop fades to sustained silence and ignores an older queued load", () => {
  const processor = new PatchbayProcessor();
  message(processor, {
    type: "load",
    patch: tone(),
    playing: true,
    requestId: 1,
    generation: 2,
  });
  for (let i = 0; i < 10; i++) block(processor);
  message(processor, { type: "stop", generation: 3 });
  for (let i = 0; i < 5; i++) block(processor);
  assert.equal(processor.playing, false);
  assert.ok(block(processor).every((channel) => channel.every((v) => v === 0)));
  message(processor, {
    type: "load",
    patch: tone(440),
    playing: true,
    requestId: 2,
    generation: 2,
  });
  assert.equal(processor.playing, false);
  assert.equal(processor.messages.at(-1).cancelled, true);
});

test("repeated invalid parameter diagnostics are bounded, stale parameters are ignored", () => {
  const processor = new PatchbayProcessor();
  message(processor, {
    type: "load",
    patch: tone(),
    playing: true,
    requestId: 1,
    generation: 4,
  });
  for (let i = 0; i < 100; i++)
    message(processor, {
      type: "param",
      nodeId: "missing",
      name: "gain",
      value: 1,
      generation: 4,
    });
  assert.equal(processor.messages.filter((m) => m.type === "error").length, 1);
  message(processor, {
    type: "param",
    nodeId: "missing2",
    name: "gain",
    value: 1,
    generation: 3,
  });
  assert.equal(processor.messages.filter((m) => m.type === "error").length, 1);
});

test("worklet runtime exceptions produce silence and one fatal notification", () => {
  const processor = new PatchbayProcessor();
  message(processor, {
    type: "load",
    patch: tone(),
    playing: true,
    requestId: 1,
    generation: 7,
  });
  processor.engine.process = () => {
    throw new Error("synthetic render fault");
  };
  const result = block(processor);
  block(processor);
  assert.ok(result.every((channel) => channel.every((v) => v === 0)));
  assert.equal(processor.playing, false);
  const errors = processor.messages.filter((m) => m.type === "error");
  assert.equal(errors.length, 1);
  assert.equal(errors[0].fatal, true);
  assert.equal(errors[0].generation, 7);
});

test("worklet constructor patch follows validated load path for deterministic offline contexts", () => {
  const p = tone();
  const processor = new PatchbayProcessor({
    processorOptions: { patch: p, generation: 9 },
  });
  assert.equal(processor.playing, true);
  assert.equal(processor.generation, 9);
  assert.equal(processor.messages[0].type, "ready");
  assert.ok(block(processor)[0].some((v) => v !== 0));
});
