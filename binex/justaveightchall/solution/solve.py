#!/usr/bin/env python3

import ssl
from pwn import *

def conn():
    if not args.REMOTE:
        p = remote("localhost", 31337)
    else:
        p = remote("addr", 1337, ssl=True, ssl_context=ssl.create_default_context())

    return p


def main():
    p = conn()

    # good luck pwning :)
    pl = base64.b64encode(open("exploit.js", "rb").read())
    p.recvuntil(b'base64 js>')
    p.sendline(pl)

    p.interactive()


if __name__ == "__main__":
    main()