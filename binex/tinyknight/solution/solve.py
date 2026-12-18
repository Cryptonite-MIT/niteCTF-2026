#!/usr/bin/env python3
"""Compile solver.c and upload it to a TinyKnight endpoint. One command.

Usage:
    ./pwn.py <port> [--host HOST] [--solver FILE] [--ssl]

Auto-finds solver.c in the current dir, script dir, or their solution/ subdir.
Compiles with shrink.sh's musl-gcc flags (and upx if present), then uploads via
upload.py's chunked base64 method.
"""

import argparse
import base64
import os
import shutil
import subprocess
import sys

CHUNK = 256


def find_solver(explicit):
    here = os.path.dirname(os.path.abspath(__file__))
    candidates = [explicit] if explicit else [
        "solver.c",
        os.path.join("solution", "solver.c"),
        os.path.join(here, "solver.c"),
        os.path.join(here, "solution", "solver.c"),
    ]
    for path in candidates:
        if path and os.path.isfile(path):
            return os.path.abspath(path)
    sys.exit("error: solver.c not found (looked in current dir and script dir)")


def compile_solver(source):
    if not shutil.which("musl-gcc"):
        sys.exit("error: musl-gcc not found (install: yay -S musl)")
    out = os.path.splitext(source)[0]
    cmd = [
        "musl-gcc", "-Os", "-static", "-flto", "-s",
        "-ffunction-sections", "-fdata-sections",
        "-Wl,--gc-sections",
        "-fno-ident", "-fno-asynchronous-unwind-tables",
        source, "-o", out,
    ]
    print(f"[*] compiling {source} -> {out}")
    subprocess.run(cmd, check=True)
    if shutil.which("upx"):
        subprocess.run(["upx", "--best", "--ultra-brute", out],
                       check=True, stdout=subprocess.DEVNULL)
    else:
        print("[!] upx not found; binary larger than needed")
    print(f"[*] built {out} ({os.path.getsize(out)} bytes)")
    return out


def upload(host, port, binary, ssl=False, remote_cmd="./exp"):
    from pwn import context, remote  # pwntools

    blob = base64.b64encode(open(binary, "rb").read()).decode()
    context.log_level = "info"
    io = remote(host, port, ssl=ssl)
    io.recvuntil(b"$ ")

    for idx, off in enumerate(range(0, len(blob), CHUNK)):
        redir = ">" if idx == 0 else ">>"
        io.sendline(f"echo -n {blob[off:off + CHUNK]} {redir} b64".encode())
        io.recvuntil(b"$ ")

    for cmd in (b"base64 -d b64 > exp", b"chmod 755 exp"):
        io.sendline(cmd)
        io.recvuntil(b"$ ")

    io.sendline(remote_cmd.encode())
    io.interactive()


def main():
    parser = argparse.ArgumentParser(description="Build and upload TinyKnight solver.")
    parser.add_argument("port", type=int, help="remote port")
    parser.add_argument("--host", default="127.0.0.1", help="remote host (default: 127.0.0.1)")
    parser.add_argument("--solver", help="path to solver.c (auto-detected by default)")
    parser.add_argument("--ssl", action="store_true", help="wrap connection in TLS")
    parser.add_argument("--cmd", default="./exp", help="remote command (default: ./exp)")
    args = parser.parse_args()

    binary = compile_solver(find_solver(args.solver))
    upload(args.host, args.port, binary, ssl=args.ssl, remote_cmd=args.cmd)


if __name__ == "__main__":
    main()
