#!/usr/bin/env python3
"""
Usage:
    python3 upload.py <host> <port> <path-to-static-binary> [remote-cmd]

Example:
    python3 upload.py 127.0.0.1 1337 ./exp
    python3 upload.py 127.0.0.1 1337 ./exp ./exp
"""
import base64
import os
import sys

from pwn import context, log, remote

CHUNK = 256


def wait_prompt(io):
    io.recvuntil(b"$ ")


def main():
    if len(sys.argv) not in (4, 5):
        print(f"usage: {sys.argv[0]} <host> <port> <binary> [remote-cmd]",
              file=sys.stderr)
        sys.exit(1)

    host = sys.argv[1]
    port = int(sys.argv[2])
    path = sys.argv[3]
    remote_cmd = sys.argv[4] if len(sys.argv) == 5 else "./exp"

    data = open(path, "rb").read()
    blob = base64.b64encode(data).decode()

    context.log_level = "info"
    io = remote(host, port)
    wait_prompt(io)

    for idx, off in enumerate(range(0, len(blob), CHUNK)):
        redir = ">" if idx == 0 else ">>"
        line = f"echo -n {blob[off:off + CHUNK]} {redir} b64"
        io.sendline(line.encode())
        wait_prompt(io)

    io.sendline(b"base64 -d b64 > exp")
    wait_prompt(io)
    io.sendline(b"chmod 755 exp")
    wait_prompt(io)
    io.sendline(remote_cmd.encode())
    io.interactive()


if __name__ == "__main__":
    main()
