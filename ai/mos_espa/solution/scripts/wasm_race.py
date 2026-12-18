"""Gymnasium wrapper for the released round WASM."""
import json
from pathlib import Path
import subprocess

import gymnasium as gym
import numpy as np


class WasmRace(gym.Env):
    metadata = {'render_modes': []}

    def __init__(self, artifact: Path, seed_base=1):
        super().__init__()
        self.process = subprocess.Popen(
            ['node', str(Path(__file__).with_name('wasm_bridge.mjs')), str(artifact)],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            text=True, bufsize=1,
        )
        self.action_space = gym.spaces.Box(-1.0, 1.0, shape=(4,), dtype=np.float32)
        self.observation_space = gym.spaces.Box(-np.inf, np.inf, shape=(128,), dtype=np.float32)
        self.seed_base = seed_base
        self.episode = 0
        self.stack = np.zeros((4, 32), dtype=np.float32)

    def _request(self, command):
        self.process.stdin.write(json.dumps(command, separators=(',', ':')) + '\n')
        self.process.stdin.flush()
        line = self.process.stdout.readline()
        if not line:
            raise RuntimeError('WASM bridge exited: ' + self.process.stderr.read()[-1000:])
        result = json.loads(line)
        if 'error' in result:
            raise RuntimeError(result['error'])
        return result

    def reset(self, *, seed=None, options=None):
        super().reset(seed=seed)
        self.episode += 1
        seed = int(seed if seed is not None else self.seed_base + self.episode)
        observation = np.asarray(self._request({'op': 'reset', 'seed': seed})['observation'], dtype=np.float32)
        self.stack[:] = observation
        return self.stack.flatten().copy(), {}

    def step(self, action):
        result = self._request({'op': 'step', 'action': np.asarray(action, dtype=np.float32).tolist()})
        self.stack[:-1] = self.stack[1:]
        self.stack[-1] = result['observation']
        reward = float(result['reward'])
        if result['won']:
            reward += 100.0
        return self.stack.flatten().copy(), reward, bool(result['done']), False, {'gates': result['gates'], 'won': result['won']}

    def close(self):
        if self.process.poll() is None:
            try:
                self._request({'op': 'close'})
            finally:
                self.process.terminate()
                self.process.wait(timeout=5)
