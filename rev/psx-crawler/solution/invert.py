import struct
M = 0xFFFFFFFF
rotl = lambda x, s: ((x << s) | (x >> (32 - s))) & M

K = [0x46C73449,0x42A518FF,0x30356ECF,0xC25ACEA7,0xDA686293,0x8DC65AF7]

P = struct.pack("<3I", 0x6000207, 0x4000305, 0x5000105)

T = [0xFC6BB681,0x5A7D98D,0xB007FF4F,0xAE0EC1B7,
     0xFE42DD8D,0x6076A509,0x66AB6104,0xE5FBB529]

def F(a, k, w):
    x = (w + a) & M
    x ^= x >> 15
    x = (k * x) & M
    x = rotl(x, (w >> 27) | 1)
    return x ^ (x >> 12)

# the real checksum rounds
def fwd(a, b, c, d):
    for r in range(6):
        w  = T[P[2*r] & 7] ^ T[P[2*r+1] & 7]
        w2 = w ^ 0x5BD1E995
        a, b, c, d = F(a, K[r], w) ^ b, c, F(c, K[r] ^ 0x1000193, w2) ^ d, a
    return a, b, c, d

a, b, c, d = 0x5AB461BB, 0x07EF60F9, 0x23A44C4A, 0x6B1B4566   # a' b' c' d'
for r in range(5, -1, -1):                                    # undo round 5 .. 0
    w  = T[P[2*r] & 7] ^ T[P[2*r+1] & 7]
    w2 = w ^ 0x5BD1E995
    c0 = b                                  # c = b'
    a0 = d                                  # a = d'
    b0 = a ^ F(a0, K[r], w)                 # b = a' ^ F(a)
    d0 = c ^ F(c0, K[r] ^ 0x1000193, w2)    # d = c' ^ G(c)
    a, b, c, d = a0, b0, c0, d0

if fwd(a, b, c, d) == (0x5AB461BB, 0x07EF60F9, 0x23A44C4A, 0x6B1B4566):
    print(struct.pack("<4I", a, b, c, d).hex())
