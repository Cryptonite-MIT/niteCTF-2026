#!/usr/bin/env python3
import os
import select
import subprocess
import sys
import time

D8_PATH = "/usr/local/bin/d8"
WORK_DIR = "/opt/chall"
MAX_SCRIPT = 0x100000
TIMEOUT = 20


def emit(data):
    if data:
        sys.stdout.buffer.write(data)
        sys.stdout.buffer.flush()


def read_script():
    fd = sys.stdin.fileno()
    os.set_blocking(fd, False)
    data = bytearray()
    last_data = time.monotonic()
    while len(data) < MAX_SCRIPT:
        ready, _, _ = select.select([fd], [], [], 0.5)
        if ready:
            chunk = os.read(fd, 65536)
            if not chunk:
                break
            data.extend(chunk)
            last_data = time.monotonic()
        elif data and time.monotonic() - last_data > 1.0:
            break
        elif not data and time.monotonic() - last_data > 5.0:
            break
    return bytes(data)


def main():
    print("reading script")
    script = read_script()
    if not script:
        return

    fd = os.memfd_create("v8exp-script")
    try:
        os.write(fd, script)
        os.lseek(fd, 0, 0)
        path = f"/proc/self/fd/{fd}"

        try:
            proc = subprocess.run(
                [D8_PATH, path],
                cwd=WORK_DIR,
                pass_fds=(fd,),
                stdin=subprocess.DEVNULL,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                timeout=TIMEOUT,
            )
            emit(proc.stdout)
            emit(proc.stderr)
        except subprocess.TimeoutExpired as e:
            emit(e.stdout or b"")
            emit(e.stderr or b"")
    finally:
        os.close(fd)


if __name__ == "__main__":
    main()
