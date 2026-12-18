import readline from 'node:readline';
import { DroneEnv } from './wasm_env.mjs';

const env = await DroneEnv.open(process.argv[2] || 'web/rounds/round-1.wasm');
const lines = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
for await (const line of lines) {
  try {
    const command = JSON.parse(line);
    let result;
    if (command.op === 'reset') {
      result = { observation: [...env.reset(String(command.seed))] };
    } else if (command.op === 'step') {
      const step = env.step(command.action);
      result = { ...step, observation: [...step.observation] };
    } else if (command.op === 'close') {
      env.close();
      result = { closed: true };
      process.stdout.write(JSON.stringify(result) + '\n');
      break;
    } else {
      throw new Error('unknown operation');
    }
    process.stdout.write(JSON.stringify(result) + '\n');
  } catch (error) {
    process.stdout.write(JSON.stringify({ error: error.message }) + '\n');
  }
}
