## Mos Espa 

We are given a round-specific WASM race and asked to submit a drone policy. Three opponents start roughly 85 gates ahead, and we have to cross all 369 gates before them. We need a comeback. The upload contains neural-network weights, so we first need the WASM interface and the required model shape.

### Looking at the WASM

The exports have short names, but they give us what we need. `x1` returns the round ID, `x2` says an observation has **32 floats**, and `x3` says an action has **4 floats**. `x5` creates the simulation. `x7`, `x8`, and `x9` reset it with a seed, apply an action, and read the observation. `xa` through `xd` expose reward, completion, gate count, and the win result. We can therefore run the same WASM against many seeds.

The most useful pair is `x10`/`x11`: they point to the JSON upload schema in WASM memory. [wasm_env.mjs](scripts/wasm_env.mjs) reads it directly:

```js
const schema = JSON.parse(new TextDecoder().decode(
  new Uint8Array(game.memory.buffer, game.x10(), game.x11())
));
```

Now we know the model contract: stack four observations **oldest first** for 128 inputs, then use two 128-unit hidden layers and four outputs, with `tanh` after each layer. The outputs, in `[-1, 1]`, control forward thrust, lateral thrust, yaw, and vertical thrust. On reset the first observation fills all four frames; each step shifts in the newest frame.

The observation itself tells us what a controller should pay attention to:

| Indices in each 32-float frame | Useful information |
| --- | --- |
| `0–3` | Local velocity and yaw rate |
| `9–17` | Cached gate offset, next gate offset, and heading error |
| `18–21` | Gate progress, time remaining, and opponent progress |
| `22–28` | Radio signal, interference, age, validity, and uncertainty |

Guidance can be delayed or stale. Crossing a gate requires moving forward through its plane, passing within its radius, and facing within about 0.45 radians of its heading. [fit_actor.py](scripts/fit_actor.py) shows the fields our controller uses.

The upload is exactly **134,184 bytes**: a 24-byte `DRONEPOL` header with version, round ID, and FNV-1a checksum, followed by **33,540 little-endian float32 weights** in `W1, b1, W2, b2, W3, b3` order. Weights must be finite and within `[-64, 64]`. [export_policy.py](scripts/export_policy.py) encodes them.

### Building the model

There are multiple ways to solve the challenge. The following is just one of many architectures:

1. [tune_teacher_wasm.mjs](scripts/tune_teacher_wasm.mjs) searches six gains of a handwritten teacher: lookahead, next-gate blend, lateral gain, slow-down distance, slow speed, and forward gain. It also compares ordinary guidance with a stale-guidance-aware variant. We select the variant with more wins on separate seeds.
2. [fit_actor.py](scripts/fit_actor.py) collects teacher-flown races and fits an actor to the teacher's four actions using mean squared error. The actor has the required `128 → 128 → 128 → 4` tanh shape.
3. We resume the actor in the same script for **DAgger**. The actor flies while the teacher labels the states it actually reaches, and we fit the actor again. This addresses errors that move it away from the teacher's original flight path.
4. [evaluate_wasm.mjs](scripts/evaluate_wasm.mjs) tests the imitation and DAgger policies on separate seeds. We keep the better one, then run [tune_output_layer.py](scripts/tune_output_layer.py) to adjust output-layer gains and biases. [export_policy.py](scripts/export_policy.py) packages the selected actor.

#### Workflow architecture

![Mos Espa solve workflow](images/architecture.png)

This is one possible workflow. Other controllers, models, and training architectures could solve the challenge. the uploaded weights still have to match the WASM's fixed policy schema.

