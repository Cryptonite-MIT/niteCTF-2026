#!/usr/bin/env python3
"""Send a d8 JavaScript payload to the challenge over TLS.

Usage:
    python3 send_remote.py <host> <port> <script.js> [output.bin]
"""
import subprocess
import sys


def main() -> int:
    if len(sys.argv) not in (4, 5):
        print(f"usage: {sys.argv[0]} <host> <port> <script.js> [output.bin]",
              file=sys.stderr)
        return 2

    host = sys.argv[1]
    port = sys.argv[2]
    script_path = sys.argv[3]
    output_path = sys.argv[4] if len(sys.argv) == 5 else None

    with open(script_path, "rb") as f:
        payload = f.read()

    cmd = [
        "openssl", "s_client",
        "-quiet", "-connect", f"{host}:{port}",
        "-servername", host,
    ]
    proc = subprocess.Popen(
        cmd,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    try:
        out, _ = proc.communicate(payload, timeout=40)
    except subprocess.TimeoutExpired:
        proc.kill()
        out, _ = proc.communicate()

    if output_path:
        with open(output_path, "wb") as f:
            f.write(out)
    sys.stdout.buffer.write(out)
    sys.stdout.buffer.flush()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
