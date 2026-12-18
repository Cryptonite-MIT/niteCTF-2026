from pwn import *
from sage.all import *
from sage.groups.generic import bsgs
from exchange import FP, ORD, warp, E256, G256, n256, p256, pack, _Fp2
import hashlib
from Crypto.Cipher import AES
context.log_level = "error"
ld, KW, CW = 100, 20, 236
io = remote("antfarm.challsa.etin4040tpyrc.win", 1337, ssl=True)
def coords(tag):
    io.recvuntil(tag + b" ")
    return [int(x, 16) for x in io.recvline().decode().split()]
def field(tag):
    io.recvuntil(tag + b" ")
    return io.recvline().decode().strip()
io.sendline(b"1")
Px, Py = coords(b"P")
Qx, Qy = coords(b"Q")
leaked = []
for _ in range(3):
    io.sendline(b"2")
    io.recvuntil(b"out ")
    leaked.append(int(io.recvline(), 16))
io.sendline(b"3")
Gx, Gy = coords(b"G")
Bx, By = coords(b"B")
ct = bytes.fromhex(field(b"ct"))
io.sendline(b"4")
io.sendlineafter(b"message for bob.", b"solveme")
if b"tape is full" in io.recvuntil([b"signs your message", b"tape is full"]):
    print("signature budget exhausted -- reset /tmp/sig_budget on the server"); exit(1)
msg = bytes.fromhex(field(b"msg"))
r = int(field(b"r"), 16)
s = int(field(b"s"), 16)
io.close()
P, Q = E256(Px, Py), E256(Qx, Qy)
e = bsgs(Q, P, (2, 2**20), operation='+')
march = lambda R: int((e * R).xy()[0]) * Q
R1 = None
for g in range(1 << 16):
    try:
        pts = E256.lift_x(GF(p256)((leaked[0] << 16) | g), all=True)
    except ValueError:
        pts = []
    for cand in pts:
        R2 = march(cand)
        if (int(R2.xy()[0]) >> 16) != leaked[1]: continue
        R3 = march(R2)
        if (int(R3.xy()[0]) >> 16) != leaked[2]: continue
        R1 = cand; break
    if R1: break
R2 = march(R1); R3 = march(R2); R4 = march(R3); R5 = march(R4); R6 = march(R5)
a = int.from_bytes(hashlib.sha256(int(R4.xy()[0]).to_bytes(32, 'big')).digest(), 'big') % FP or 1
keph = int.from_bytes(hashlib.sha256(int(R5.xy()[0]).to_bytes(32, 'big')).digest(), 'big') % ORD or 1
C = int(R6.xy()[0]) >> KW
Ec = EllipticCurve(_Fp2, [_Fp2(a), 0])
Gp, Bp = Ec(_Fp2(Gx), _Fp2(Gy)), Ec(_Fp2(Bx), _Fp2(By))
shared = Bp.tate_pairing(warp(Gp), ORD, 2) ** (keph % ORD)
f1 = AES.new(hashlib.sha256(pack(shared)).digest()[:16], AES.MODE_CTR, nonce=b'\x00'*8).decrypt(ct)
h = int.from_bytes(hashlib.sha256(msg).digest(), 'big') % n256
Kd, Kb, Ke = 1 << ld, 1 << KW, 1 << 120
rows = [[(s * pow(2, CW, n256) - r * pow(2, ld, n256)) % n256, Kd, 0, 0],
        [(-r) % n256, 0, Kb, 0], [n256, 0, 0, 0], [(h - s * C) % n256, 0, 0, Ke]]
f2 = None
for row in Matrix(ZZ, rows).LLL():
    for sgn in (1, -1):
        _, c1, c2, c3 = [sgn * int(v) for v in row]
        if abs(c3) != Ke or c1 % Kd or c2 % Kb: continue
        d = ((abs(c1) // Kd) << ld) + abs(c2) // Kb
        k = (((d >> ld) << CW) + C) % n256
        if 0 < d < Ke and k and inverse_mod(k, n256) * (h + d * r) % n256 == s:
            f2 = int(d).to_bytes(15, 'big')
print((f1 + f2).decode())
