import { DroneEnv } from './wasm_env.mjs';

const artifact = process.argv[2];
if (!artifact) throw new Error('usage: node scripts/tune_teacher_wasm.mjs <round.wasm> [trials]');
const trials = Number(process.argv[3] || 300);
const env = await DroneEnv.open(artifact);
let rng = 20261201n;
const mask = (1n << 64n) - 1n;
function unit() {
  rng ^= rng >> 12n;
  rng ^= (rng << 25n) & mask;
  rng ^= rng >> 27n;
  rng &= mask;
  return Number(((rng * 0x2545f4914f6cdd1dn) & mask) >> 32n) / 0xffffffff;
}
function clip(value, low, high) { return Math.max(low, Math.min(high, value)); }

const staleAware = process.env.STALE_AWARE === '1';
function action(o, p) {
  const vx = o[0] * 12, vy = o[1] * 12, vz = o[2] * 4, yawRate = o[3] * 2.5;
  const stale = staleAware && o[16] > 0 && o[24] * vx >= o[16] * 30 - 0.3;
  const dx = (stale ? o[15] : o[9]) * 30, dy = (stale ? o[17] : o[10]) * 30, nextDy = o[17] * 30;
  const dz = (stale ? o[12] : o[11]) * 8, nextDz = o[12] * 8;
  const headingError = stale ? 0 : o[14] * Math.PI;
  const blend = stale ? 1 : clip((dx - 1) / p[0], 0, 1);
  const targetY = dy + (nextDy - dy) * (1 - blend) * p[1];
  const desiredVy = clip(targetY * p[2], -9, 9);
  const desiredVx = dx < -0.25 ? -5 : dx < p[3] && (Math.abs(dy) > 1.7 || Math.abs(headingError) > 0.18) ? p[4] : 12;
  const forward = clip((desiredVx - vx) * p[5], -1, 1), lateral = clip((desiredVy - vy) * 0.8, -1, 1);
  const targetZ = dz + (nextDz - dz) * (1 - blend) * 0.3;
  const desiredVz = clip(targetZ * 1.8, -3, 3);
  return [forward, lateral, clip(headingError * 2 - yawRate * 0.8, -1, 1),
          clip((desiredVz - vz) * 0.9 + 0.18 * (forward * forward + 0.64 * lateral * lateral), -1, 1)];
}
function scored(p, seeds) {
  let total = 0, wins = 0;
  for (const seed of seeds) {
    env.reset(seed);
    let last;
    let steps = 0;
    while (true) {
      last = env.step(action(env.observation(), p));
      steps++;
      if (last.done) break;
    }
    wins += Number(last.won);
    total += (env.gateCount - last.gates) * 100 + steps - (last.won ? 2000 : 0);
  }
  return [total / seeds.length, wins];
}

let best = [Infinity, null];
try {
  for (let i = 0; i < trials; i++) {
    const p = i === 0 ? [8, 0.4, 1.5, 4, 4, 0.8] :
      [4 + 16 * unit(), 0.1 + 0.9 * unit(), 0.5 + 2.5 * unit(),
       1.5 + 6 * unit(), 1 + 7 * unit(), 0.4 + 1.2 * unit()];
    const [value, wins] = scored(p, [9000, 9001, 9002]);
    if (value < best[0]) {
      best = [value, p];
      console.log(JSON.stringify({ trial: i, score: value, wins, parameters: p }));
    }
  }
  const refinementSeeds = Array.from({ length: 10 }, (_, i) => 9050 + i);
  const bounds = [[4, 20], [0.1, 1], [0.5, 3], [1.5, 7.5], [1, 8], [0.4, 1.6]];
  let [refinedScore] = scored(best[1], refinementSeeds);
  for (let i = 0; i < 12; i++) {
    const candidate = best[1].map((value, parameter) =>
      clip(value * (0.9 + 0.2 * unit()), ...bounds[parameter]));
    const [score, wins] = scored(candidate, refinementSeeds);
    if (score < refinedScore) {
      refinedScore = score;
      best = [score, candidate];
      console.log(JSON.stringify({ refinement: i, score, wins, parameters: candidate }));
    }
  }
  const [score, wins] = scored(best[1], Array.from({ length: 20 }, (_, i) => 9100 + i));
  console.log(JSON.stringify({ heldout: true, score, wins, parameters: best[1] }));
} finally {
  env.close();
}
