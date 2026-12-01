# Patch format version 1

PATCHBAY patches are UTF-8 JSON documents. Export one with Save or the CLI:

```sh
node tools/patchbay.mjs export glasshouse --out renders/glasshouse.patch.json
```

## Document fields

| Field | Meaning |
| --- | --- |
| `format` | The literal string `patchbay`. |
| `version` | Schema version; this engine reads version `1`. Unknown versions fail explicitly. |
| `metadata` | ID, name, description, category and tags. The ID is an ASCII identifier. |
| `seed` | Unsigned 32-bit integer for deterministic per-node random streams. |
| `transport` | BPM from 20–300 and beats per bar from 1–16. |
| `nodes` | Stable IDs, registered types, workspace x/y coordinates and named parameter values. |
| `connections` | Stable cable IDs, source/destination node and port, and optional gain. |
| `macros` | Named 0–1 controls with mappings to one or more numeric parameters. |
| `view` | Workspace x/y translation and zoom. |

The loader fills registered default parameters and ordinary optional UI metadata before validation.
The serializer emits those normalized values with two-space indentation. The file is both a musical
starting configuration and a diffable engineering artifact.

## Minimal audible document

This complete example can be saved as `tone.patch.json` and rendered or imported. Omitted module
parameters receive their registered defaults.

```json
{
  "format": "patchbay",
  "version": 1,
  "metadata": { "id": "tone", "name": "A simple tone" },
  "seed": 42,
  "transport": { "bpm": 110, "beatsPerBar": 4 },
  "nodes": [
    { "id": "tone", "type": "oscillator", "x": 40, "y": 100,
      "params": { "wave": "sine", "frequency": 220, "level": 0.2 } },
    { "id": "output", "type": "output", "x": 330, "y": 100,
      "params": { "gain": 0.65 } }
  ],
  "connections": [
    { "id": "sound", "from": { "node": "tone", "port": "out" },
      "to": { "node": "output", "port": "in" }, "gain": 1 }
  ],
  "macros": []
}
```

## Ports, modulation and macros

Ordinary port names come from the module descriptor. A parameter destination begins with `$`,
such as `$cutoff`. Its numeric value is the saved base plus the sum of source signal × cable gain.
Depth uses native units; a cutoff depth of 1200 means 1200 Hz per unit of source signal. The
destination descriptor clamps the result to its allowed range. Numeric structural parameters
marked nonmodulatable do not expose such a port.

Note and trigger cables preserve timing and event data, so their cable gain must be one. Audio
and control routes may use signed gains. Note streams contain floating MIDI pitch and intrinsic
duration, but transient event buffers are not serialized into the patch.

A macro maps a normalized value to target `min` and `max`, optionally with `curve: "log"` for
strictly positive endpoints. Macro edits update the saved target parameters. Factory patches
apply their initial macro values to those parameters before delivery. User patches preserve
saved parameters as authoritative: importing does not silently reapply macro values and overwrite
subsequent manual parameter edits.

## Limits and evolution

Graph limits are 256 nodes, 1024 cables and 32 macros. Imported files are capped at 2 MB. Node and
cable IDs use 1–64 ASCII letters, digits, hyphens or underscores. Parameter types, ranges and enum
values are validated against the current registry. Unknown node/parameter names, incompatible
cables and zero-delay cycles produce diagnostic errors.

Schema evolution will use explicit version migrations. There is no implicit best-effort migration
of unknown future formats. Keeping initial musical state separate from any future running-state
snapshot avoids binding ordinary patch files to implementation-specific voice, buffer or random
cursor layouts.

Saved patches do not contain currently sounding notes, delay tails, random generator cursors,
monitor volume or a performance recording. Loading a patch restarts its seeded composition.
