import argparse
import json
from pathlib import Path
import random
import struct
import subprocess
import tempfile

from export_policy import encode, WEIGHTS

HIDDEN = 128
OUTPUT_START = 128 * 128 + 128 + 128 * 128 + 128
BIAS_START = OUTPUT_START + HIDDEN * 4


def transformed(base, params):
    weights = base.copy()
    for action in range(4):
        gain, bias = params[action * 2:action * 2 + 2]
        start = OUTPUT_START + action * HIDDEN
        for i in range(HIDDEN):
            weights[start + i] = base[start + i] * gain
        weights[BIAS_START + action] = base[BIAS_START + action] * gain + bias
    return weights


def score(artifact, file, seeds):
    command = ['node', str(Path(__file__).with_name('evaluate_wasm.mjs')), str(artifact), str(file), *map(str, seeds)]
    result = subprocess.run(command, text=True, capture_output=True, check=True)
    races = json.loads(result.stdout)
    value = sum((1000 if race['won'] else 0) + race['gates'] - race['steps'] / 10000 for race in races) / len(races)
    return value, sum(race['won'] for race in races), races


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--base', type=Path, required=True)
    parser.add_argument('--artifact', type=Path, default=Path('web/rounds/round-1.wasm'))
    parser.add_argument('--round', type=int, default=1)
    parser.add_argument('--iterations', type=int, default=50)
    parser.add_argument('--output', type=Path, default=Path('models/player-round-1.bin'))
    args = parser.parse_args()
    data = args.base.read_bytes()
    base = list(struct.unpack(f'<{WEIGHTS}f', data[24:]))
    if data[:8] != b'DRONEPOL' or len(base) != WEIGHTS:
        raise ValueError('invalid base policy')
    rng = random.Random(202611)
    train_seeds = list(range(1000, 1010))
    test_seeds = list(range(9000, 9020))
    params = [1.0, 0.0] * 4
    widths = [0.12, 0.10] * 4
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as temp:
        candidate = Path(temp) / 'candidate.bin'
        candidate.write_bytes(encode(args.round, transformed(base, params)))
        best, wins, _ = score(args.artifact, candidate, train_seeds)
        print(f'initial train score={best:.2f} wins={wins}/10', flush=True)
        for iteration in range(args.iterations):
            proposal = [p + rng.gauss(0, width) for p, width in zip(params, widths)]
            for action in range(4):
                proposal[action * 2] = max(0.1, proposal[action * 2])
            candidate.write_bytes(encode(args.round, transformed(base, proposal)))
            value, wins, _ = score(args.artifact, candidate, train_seeds)
            if value > best:
                best, params = value, proposal
                print(f'iteration={iteration} train_score={best:.2f} wins={wins}/10 params={params}', flush=True)
        args.output.write_bytes(encode(args.round, transformed(base, params)))
        held, wins, races = score(args.artifact, args.output, test_seeds)
        print(f'held_out_score={held:.2f} wins={wins}/20 failed_seeds={[r["seed"] for r in races if not r["won"]]}', flush=True)
        print(f'saved {args.output}', flush=True)


if __name__ == '__main__':
    main()
