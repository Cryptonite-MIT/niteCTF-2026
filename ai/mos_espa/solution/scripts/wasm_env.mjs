import fs from 'node:fs/promises';

const canvas = {
  f0() {}, f1() {}, f2() {}, f3() {}, f4() {},
};

function seedWords(seed) {
  if (typeof seed === 'number' && (!Number.isSafeInteger(seed) || seed < 0)) throw new Error('Seed must be a nonnegative safe integer, bigint, or decimal string');
  const value = BigInt(seed);
  if (value < 0n || value > 0xffffffffffffffffn) throw new Error('Seed exceeds u64 range');
  return [Number(value & 0xffffffffn), Number(value >> 32n)];
}

/** Headless training wrapper for the exact round WASM used by the site. */
export class DroneEnv {
  static async open(path, seed = 1) {
    const bytes = await fs.readFile(path);
    const { instance } = await WebAssembly.instantiate(bytes, { c: canvas });
    const game = instance.exports;
    const handle = game.x5(...seedWords(seed));
    if (!handle) throw new Error('WASM game_create failed');
    return new DroneEnv(game, handle);
  }

  constructor(game, handle) {
    this.game = game;
    this.handle = handle;
    this.roundId = game.x1();
    this.actionLength = game.x3();
    this.observationLength = game.x2();
    this.gateCount = game.x4(handle);
    if (typeof game.x10 !== 'function' || typeof game.x11 !== 'function') throw new Error('WASM does not expose the policy upload schema');
    this.policySchema = JSON.parse(new TextDecoder().decode(new Uint8Array(game.memory.buffer, game.x10(), game.x11())));
  }

  observation() {
    const ptr = this.game.x9(this.handle);
    if (!ptr) throw new Error('Observation pointer unavailable');
    return Float32Array.from(new Float32Array(this.game.memory.buffer, ptr, this.observationLength));
  }

  reset(seed) {
    const status = this.game.x7(this.handle, ...seedWords(seed));
    if (status !== 0) throw new Error(`reset failed: ${status}`);
    return this.observation();
  }

  step(action) {
    if (action.length !== this.actionLength || action.some(x => !Number.isFinite(x) || x < -1 || x > 1)) throw new Error('Invalid continuous action');
    const status = this.game.x8(this.handle, ...action);
    if (status !== 0) throw new Error(`step failed: ${status}`);
    return {
      observation: this.observation(),
      reward: this.game.xa(this.handle),
      done: Boolean(this.game.xb(this.handle)),
      gates: this.game.xc(this.handle),
      won: Boolean(this.game.xd(this.handle)),
    };
  }

  close() {
    if (this.handle) this.game.x6(this.handle);
    this.handle = 0;
  }
}

if (process.argv[1]?.endsWith('wasm_env.mjs')) {
  const env = await DroneEnv.open(process.argv[2] || 'web/rounds/round-1.wasm');
  let state = env.reset(42);
  for (let i = 0; i < 100 && !env.game.xb(env.handle); i++) state = env.step([1, 0, 0, 0]).observation;
  console.log({ roundId: env.roundId, gates: env.gateCount, observationLength: state.length, policySchema: env.policySchema, first: state[0] });
  env.close();
}
