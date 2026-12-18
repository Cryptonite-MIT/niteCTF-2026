from sage.all import *
from Crypto.Util.number import bytes_to_long,inverse
import zlib

width, height, ymax, seay = 512, 512, 96, 42
air, cairn_stone, cairn_cap = 0, 15, 16
p = 340282366920938463463374607431768211297
a = 60093327578866413337475829529067670305
b = 26613026195688644983213222996848508717
domain = 11190369853120959985

with open('chal.wrld', "rb") as f:
    stuff = zlib.decompress(f.read()[4:])

yvals = stuff[:width*height]
editcount = bytes_to_long(stuff[2 * width*height : 2 * width*height + 4][::-1])

edits = {}
offset = 2 *height*width  + 4
for _ in range(editcount):
    coordkey = bytes_to_long(stuff[offset : offset + 4][::-1])
    y,coord2d = coordkey%ymax,coordkey//ymax
    x,z = coord2d%width,coord2d//width
    blockid = stuff[offset+4]
    if blockid == cairn_stone or blockid == cairn_cap: 
        edits[(x,y,z)] = stuff[offset+4]
    offset += 5

shrines = []
for (x, y, z), block in edits.items():
    if block != cairn_cap or edits.get((x, y - 1, z)) != cairn_stone:
        continue
    base_y = max(yvals[z * width+ x], seay)
    pillar_h = y - (base_y + 2)
    for v,(dx,dz) in enumerate([(0, -1), (1, 0), (0, 1), (-1, 0)]):
        if edits.get((x + dx, base_y + 2, z + dz), air) == air:
            airgap = v
            break
    
    shrines.append(((z // 56) * 9 + (x // 56), airgap | ((pillar_h - 3) << 2)))

shrines.sort()

coeff,leaks = [pow(a, i + 1, p) for i, _ in shrines], [l for _, l in shrines]
consts = [(b *(c-1)* inverse(a- 1, p)) % p for c in coeff]

ts = [(c * inverse(coeff[0],p)) % p for c in coeff]
cs = [((l - c + t * consts[0]) * inverse(16,p) + (p//32)) % p for l, c, t in zip(leaks, consts, ts)]
M = block_matrix([
        [1,matrix(ZZ, [ts[1:]]),0],
        [0, p* identity_matrix(len(coeff) - 1), 0 ],
        [cs[0], matrix(ZZ, [cs[1:]]), (p//64)],
    ]).BKZ(block_size=30)

row = M[0]
y0 = (cs[0] + int(row[0])) % p
cand = ((16 * y0 - consts[0]) * inverse(coeff[0],p)) % p
if all(((t * cand + c) % p) & 0xF == l for t, c, l in zip(coeff, consts, leaks)):
    print(f'seed: {hex(cand^domain)}')
else:
    y0 = (cs[0] -int(row[0])) % p
    cand = ((16 * y0 - consts[0]) * inverse(coeff[0],p)) % p
    if all(((t * cand + c) % p) & 0xF == l for t, c, l in zip(coeff, consts, leaks)):
        print(f'seed: {hex(cand^domain)}')
    else:
        print('no work')