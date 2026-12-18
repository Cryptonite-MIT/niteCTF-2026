import fs from 'node:fs/promises';
import { DroneEnv } from './wasm_env.mjs';

const [artifact, policyPath, ...seedArgs] = process.argv.slice(2);
if (!artifact || !policyPath || !seedArgs.length) throw new Error('usage: evaluate_wasm.mjs <round.wasm> <policy.bin> <seed>...');
const bytes = await fs.readFile(policyPath);
if (bytes.subarray(0, 8).toString() !== 'DRONEPOL') throw new Error('invalid policy magic');
const roundId = bytes.readUInt32LE(12);
const weightBytes = bytes.subarray(24);
const weights = new Float32Array(weightBytes.buffer, weightBytes.byteOffset, weightBytes.length / 4);
const env = await DroneEnv.open(artifact);
if (env.roundId !== roundId) throw new Error('policy round mismatch');
const INPUTS = 128, HIDDEN = 128;
const b1 = INPUTS * HIDDEN, w2 = b1 + HIDDEN, b2 = w2 + HIDDEN * HIDDEN, w3 = b2 + HIDDEN, b3 = w3 + HIDDEN * 4;
const h1 = new Float32Array(HIDDEN), h2 = new Float32Array(HIDDEN), history = new Float32Array(INPUTS);

function action() {
  for (let j = 0; j < HIDDEN; j++) {
    let value = weights[b1 + j], base = j * INPUTS;
    for (let i = 0; i < INPUTS; i++) value += history[i] * weights[base + i];
    h1[j] = Math.tanh(value);
  }
  for (let j = 0; j < HIDDEN; j++) {
    let value = weights[b2 + j], base = w2 + j * HIDDEN;
    for (let i = 0; i < HIDDEN; i++) value += h1[i] * weights[base + i];
    h2[j] = Math.tanh(value);
  }
  const out = new Array(4);
  for (let j = 0; j < 4; j++) {
    let value = weights[b3 + j], base = w3 + j * HIDDEN;
    for (let i = 0; i < HIDDEN; i++) value += h2[i] * weights[base + i];
    out[j] = Math.tanh(value);
  }
  return out;
}

const results = [];
for (const seedText of seedArgs) {
  const seed = BigInt(seedText);
  const first = env.reset(seed);
  for (let frame = 0; frame < 4; frame++) history.set(first, frame * 32);
  let last;
  let steps = 0;
  while (true) {
    last = env.step(action());
    steps++;
    history.copyWithin(0, 32);
    history.set(last.observation, 96);
    if (last.done) break;
  }
  results.push({ seed: seed.toString(), won: last.won, gates: last.gates, steps });
}
env.close();
console.log(JSON.stringify(results));
