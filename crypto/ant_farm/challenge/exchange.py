from sage.all import *
p256 = 0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff
a256 = -3 % p256
b256 = 0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b
n256 = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551
E256 = EllipticCurve(GF(p256), [a256, b256])
G256 = E256(0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296,
            0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5)
FP = 0xa3d516db5363b3fbdb6144df52a6a6e7b620f8f2c435bb782f4ca2b027474d8b
ORD = 0x28f545b6d4d8ecfef6d85137d4a9a9b9ed883e3cb10d6ede0bd328ac09d1d363
COF = 4
_Fp = GF(FP)
_Fp2 = GF(FP**2, name='i', modulus=PolynomialRing(_Fp, 'T').gen()**2 + 1)
_i = _Fp2.gen()
_L = (FP.bit_length() + 7) // 8
def _curve(a):
    return EllipticCurve(_Fp2, [_Fp2(a), 0])

def anchor(a):
    E = _curve(a)
    x = _Fp(1)
    while True:
        rhs = x**3 + _Fp(a) * x
        if rhs.is_square():
            G = COF * E(_Fp2(x), _Fp2(rhs.sqrt()))
            if not G.is_zero() and (ORD * G).is_zero():
                return E, G
        x += 1

def warp(G):
    x, y = G.xy()
    return G.curve()(-x, _i * y)

def session(a, dB, keph):
    E, G = anchor(a)
    B = dB * G
    u = G.tate_pairing(warp(G), ORD, 2)
    shared = u ** ((dB * keph) % ORD)
    return G, B, shared

def _c(e):
    v = e.polynomial().list()
    return (int(v[0]) if len(v) > 0 else 0, int(v[1]) if len(v) > 1 else 0)

def base_x(P):
    return _c(P.xy()[0])[0]

def base_y(P):
    return _c(P.xy()[1])[0]

def pack(shared):
    c0, c1 = _c(shared)
    return c0.to_bytes(_L, 'big') + c1.to_bytes(_L, 'big')
