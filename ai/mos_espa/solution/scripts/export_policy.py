"""Convert a JSON list of fixed-architecture float weights to policy.bin."""
import json
import math
from pathlib import Path
import struct
import sys

WEIGHTS = 128 * 128 + 128 + 128 * 128 + 128 + 128 * 4 + 4


def encode(round_id, weights):
    if not 1 <= round_id < 2**32 or len(weights) != WEIGHTS:
        raise ValueError(f"expected round ID and {WEIGHTS} weights")
    body = struct.pack(f"<{WEIGHTS}f", *weights)
    if any(not math.isfinite(x) or abs(x) > 64.0 for x in weights):
        raise ValueError("weights must be finite and within ±64")
    checksum = 0xCBF29CE484222325
    for byte in body:
        checksum = ((checksum ^ byte) * 0x100000001B3) & 0xFFFFFFFFFFFFFFFF
    return b"DRONEPOL" + struct.pack("<IIQ", 1, round_id, checksum) + body


if __name__ == "__main__":
    if len(sys.argv) != 4:
        raise SystemExit("usage: export_policy.py <weights.json> <round-id> <policy.bin>")
    weights = json.loads(Path(sys.argv[1]).read_text())
    Path(sys.argv[3]).write_bytes(encode(int(sys.argv[2]), weights))
