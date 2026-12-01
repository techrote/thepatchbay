# Engine integration contract — GENESIS-001

## Platform and ownership

Native JavaScript ES modules, Node 22+, browser AudioWorklet, fixed engine block of 128 frames
by default (tests may vary it). No npm runtime dependencies. One shared checkout.

Principal: src/engine/*, src/audio/{host,processor,render-worker}.js, tools/*, integration.
DSP agent: src/audio/dsp.js, tests/dsp.test.mjs, docs/DSP.md.
Composition agent: src/composition/*, src/factory/*, tests/composition.test.mjs,
docs/COMPOSITION.md, docs/FACTORY.md.
Editor agent: index.html, style.css, src/ui/*, docs/EDITOR.md.

## Patch document

```js
{
  format: 'patchbay', version: 1,
  metadata: { id: 'glasshouse', name: 'Glasshouse', description: '...', category: 'Ambient', tags: [] },
  seed: 1234,
  transport: { bpm: 112, beatsPerBar: 4 },
  nodes: [{ id: 'clock', type: 'clock', x: 0, y: 0, params: { division: 4 } }],
  connections: [{ id:'c1', from:{node:'clock',port:'out'}, to:{node:'seq',port:'clock'}, gain:1 }],
  macros: [{ id:'motion', name:'Motion', value:0.5, targets:[{node:'filter',param:'cutoff',min:200,max:6000,curve:'log'}] }],
  view: {x:0,y:0,zoom:1}
}
```

Position fields x/y are numbers. Port names use ASCII identifiers. Numeric parameter modulation
uses a destination port named `$paramName`, for example `$cutoff`. Its input is control (audio
is also allowed explicitly). Additive modulation is in parameter units: base + sum(source * gain).
The engine clamps parameter values to declared ranges. Ordinary audio/control cable gains also
apply. Event cables may not change gain. Cycles fail validation except incoming edges to explicit
one-block `feedback` (audio) and `controlDelay` (control) nodes owned by the principal.

## Node registry

DSP exports `DSP_DEFINITIONS` (array) and `createDSPNode(type, params, env)`.
Composition exports `COMPOSITION_DEFINITIONS` (array) and `createCompositionNode(type, params, env)`.
Unknown types return null. A definition is:

```js
{ type:'oscillator', name:'Oscillator', category:'Sources', description:'...',
  inputs:{pitch:'control', fm:'audio'}, outputs:{out:'audio'},
  params:{frequency:{default:220,min:20,max:18000,step:1,scale:'log',unit:'Hz'},
          wave:{default:'saw',type:'enum',values:['sine','triangle','saw','pulse']}}
}
```

Domains: `audio`, `control`, `event` (note stream), `trigger` (clock/gate impulses).
Optional descriptor `integer:true` means numeric values must be rounded. Non-numeric params use
`type:'string'`, `'enum'`, or `'array'`; defaults must be JSON values. Use `modulatable:false`
for structural values; numeric values are otherwise modulatable. Port objects are plain maps
from port name to domain string. Registry exports `NODE_DEFINITIONS`, `getDefinition(type)`.

## DSP block interface

`env = {sampleRate, blockSize, seed, id, random}`. `random()` is deterministic per node.
`create...()` returns `{process(inputs, outputs, params, ctx)}`. Optional `reset()`.
`ctx = {frame, length, sampleRate, bpm, beatsPerBar, playing}`. Frame is absolute since reset.
`inputs[name]`: Float32Array for audio/control, array of events for event/trigger, or `null`
when disconnected. `outputs[name]`: preallocated Float32Array or reused empty event array.
Outputs are cleared by the engine before each process call. Do not change their identity.
Do not mutate inputs, upstream events, or params. State lives in the processor closure.

Numeric params are a number OR a Float32Array when smoothed/modulated. Import `param(params,
name, i)` from `../engine/math.js` (relative to module) to read either. Strings/arrays remain
plain JSON values. Read structural numeric params using `param(params,name,0)` and round.
`ctx.length` is the valid length of this block. Never assume 128 in processor code.
No allocation inside per-sample loops; bounded sparse note objects are acceptable at events.

Event: `{offset: integerSampleWithinBlock, note: midiFloat, velocity:0..1, duration:seconds}`.
Trigger: `{offset:integerSampleWithinBlock, index:integerTick, beat:musicalBeat, value:0..1}`.
Notes represent note-on with an intrinsic duration; polyphonic voices schedule releases internally.
Events sorted by offset. 256 events maximum per node output per block, enforced by runtime.
Do not emit explicit note-off messages. Silence/stop handled by processor reset or transport.

## Shared engine utilities (principal supplies)

`math.js`: `TAU`, `clamp(x,min,max)`, `param(params,key,i=0)`, `midiToHz(note,a4=440)`,
`hzToMidi(hz,a4=440)`, `createRandom(seed)`, `hashString(text)`, `seedForNode(seed,id)`.
`registry.js`: `NODE_DEFINITIONS`, `getDefinition(type)`.
`patch.js`: `createEmptyPatch()`, `normalizePatch(doc)`, `validatePatch(doc)` returning
`{ok,errors:[],warnings:[]}`, `makeNode(type,id,x,y)`, `serializePatch(patch)`, `applyMacro(patch,id,value)`.
`runtime.js`: `GraphEngine(patch,{sampleRate=48000,blockSize=128})`, `.process(left,right)`
(length <= blockSize), `.setParam(nodeId,name,value)`, `.setBpm(bpm)`, `.reset()`, `.frame`, `.stats`.
Engine output takes all nodes type `output`, ports `left` and `right` (mono `in` may be provided
by output DSP node); final DC blocker and safety peak ceiling in principal runtime.

## Browser host interface (principal supplies)

`AudioHost` exported from src/audio/host.js. `new AudioHost({onState,onMeter,onError})`.
Async `.play(patch)`, `.stop()`, async `.loadPatch(patch)` preserving whether playing,
`.setParam(nodeId,name,value)`, `.setBpm(bpm)`, `.setMaster(value0to1)`, `.dispose()`.
`.render(patch,{duration=10,sampleRate=48000,seed})` => Promise<{blob,analysis}> (WAV; worker).
`onState({playing,sampleRate,frame,bpm})`; `onMeter({peak,rms,left,right,waveform,load,frame,events})`.
`waveform` ordinary array ~128 samples, load is measured processing time/budget ratio.
Factory `src/factory/index.js` exports `FACTORY_PATCHES` (array of documents),
`getFactoryPatch(id)` (deep copy), `FACTORY_CATEGORIES`.

## UI integration

Editor imports registry/patch/host/factory directly, no bundler required. Entrypoint src/ui/app.js.
Macro values are 0..1 with per-target min/max. `applyMacro` returns a changed patch copy;
UI sends target params for smooth playback. Param edits use host.setParam; only topology changes
use host.loadPatch and reset. Seed changes explicitly reset. Save/import JSON, local autosave,
WAV render, typed cable creation/removal, node browser, meaningful inspector, undo/redo required.

## Factory IDs / candidate node names

Coordinate actual types directly between agents. DSP priority: oscillator, noise, voice, fmVoice,
pluck, drum, filter, vca, mixer, saturator, delay, reverb, chorus, pan, output, lfo, envelope,
follower, slew, math. Composition priority: clock, euclidean, sequencer, randomWalk, markov,
chord, arpeggiator, quantizer, probability, shiftRegister, macro, scene.
Factories must use only implemented/validated types. Target 20 distinct musical works.
