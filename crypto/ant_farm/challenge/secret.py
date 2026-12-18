from sage.all import inverse_mod
from random import SystemRandom
from exchange import G256, n256, ORD

_sr = SystemRandom()

def gen_line():
    e = _sr.randint(2, 2**20)
    P = G256
    Q = inverse_mod(e, n256) * G256
    return P, Q

dB = _sr.randrange(2,ORD)
flag = b"nite{y0ur_rn6_b3l0n65_70_7h3m}"
f1 = flag[:15]
f2 = flag[15:]
