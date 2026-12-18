from pwn import process, remote, context
from sage.all import GF, matrix, vector
import secrets

HOST = "twiceenclosed.challsa.etin4040tpyrc.win"
PORT = 1337
GETTAG = b"i'll ask nicely, please give me the flag"
T = 4
N_BLOCKS = 127
GOOD_EXPONENTS = [2, 4, 8, 16, 32, 64, 128]
GOOD_POSITIONS = [(N_BLOCKS + 1 - e, e) for e in GOOD_EXPONENTS] 


def gf128_mul(x, y):
    R = 0xe1 << 120
    z = 0
    v = y
    for i in range(128):
        if (x >> (127 - i)) & 1:
            z ^= v
        if v & 1:
            v = (v >> 1) ^ R
        else:
            v >>= 1
    return z


def frob_pow2(x, k):
    for i in range(k):
        x = gf128_mul(x, x)
    return x


def to_blocks(data):
    return [data[i:i + 16] for i in range(0, len(data), 16)]


def pad16(data):
    if len(data) % 16:
        data += b'\x00' * (16 - len(data) % 16)
    return data


def ghash(h, blocks):
    y = 0
    for b in blocks:
        y = gf128_mul(y ^ int.from_bytes(b, 'big'), h)
    return y


def ghash_message(h, data):
    blocks = to_blocks(pad16(data))
    blocks.append((len(data) * 8).to_bytes(16, 'big'))
    return ghash(h, blocks)


def set_block(msg, j, value):
    msg[j * 16:(j + 1) * 16] = value.to_bytes(16, 'big')


def solveLS(rows, rhs_bits):
    A = matrix(GF(2), rows)
    b = vector(GF(2), rhs_bits)
    return A.solve_right(b)



def query(io, message):
    io.sendlineafter(b'>> ', b'1')
    io.sendlineafter(b'hex >> ', message.hex().encode())
    line = io.recvline().decode().strip()
    if line == 'nope':
        return None
    t1_trunc = int(line, 16)
    t2 = int(io.recvline().decode().strip(), 16)
    return t1_trunc, t2


def forge(io, message, claimed_tag2):
    io.sendlineafter(b'>> ', b'2')
    io.sendlineafter(b'message hex >> ', message.hex().encode())
    io.sendlineafter(b'claimed tag2 hex >> ', format(claimed_tag2, '032x').encode())
    return io.recvall(timeout=2).decode()



def recover_h1(io):
    baseline = bytearray(N_BLOCKS * 16)
    baseline_t1, b = query(io, bytes(baseline))
    rows = []
    rhs_bits = []
    num_queries = 40  
    for i in range(num_queries):
        deltas = {j: secrets.randbits(128) or 1 for j, i in GOOD_POSITIONS}
        flipped = bytearray(baseline)
        for j, d in deltas.items():
            set_block(flipped, j, d)
        t1, b = query(io, bytes(flipped))
        observed_delta = t1 ^ baseline_t1

        col_outputs = []
        for i in range(128):
            basis = 1 << (127 - i)
            acc = 0
            for j, e in GOOD_POSITIONS:
                k = e.bit_length() - 1
                acc ^= gf128_mul(deltas[j], frob_pow2(basis, k))
            col_outputs.append(acc)

        for p in range(T):
            bitpos = 127 - p
            row = [(out >> bitpos) & 1 for out in col_outputs]
            rhs = (observed_delta >> (T - 1 - p)) & 1
            rows.append(row)
            rhs_bits.append(rhs)

    x = solveLS(rows, rhs_bits)
    h1 = 0
    for bit in x:
        h1 = (h1 << 1) | int(bit)
    return h1, baseline


def build_collision(h1, baseline):
    d0 = secrets.randbits(128) or 1
    h1_64 = frob_pow2(h1, 6)       
    d1 = gf128_mul(d0, h1_64)     

    m0 = bytearray(baseline)
    m1 = bytearray(baseline)
    set_block(m1, 0, d0)
    set_block(m1, 64, d1)
    return bytes(m0), bytes(m1), d0, d1
def recover_h2(d0, d1, t2_0, t2_1):
    K = t2_0 ^ t2_1

    col_outputs = []
    for i in range(128):
        basis = 1 << (127 - i)
        out = gf128_mul(d0, frob_pow2(basis, 7)) ^ gf128_mul(d1, frob_pow2(basis, 6))
        col_outputs.append(out)

    rows = []
    rhs_bits = []
    for p in range(128):
        bitpos = 127 - p
        for p in range(128):
            bitpos = 127 - p

            row = []
            for out in col_outputs:
                bit = (out >> bitpos) & 1
                row.append(bit)
            rows.append(row)

            rhs_bits.append((K >> bitpos) & 1)
    x = solveLS(rows, rhs_bits)
    h2 = 0
    for bit in x:
        h2 = (h2 << 1) | int(bit)
    return h2



def attempt():
    #io = process(["python3", "server3.py"])
    io = remote(HOST, PORT, ssl=True)

    io.recvline()  
    io.recvline() 
    h1, baseline = recover_h1(io)
    print("h1 =", hex(h1))

    m0, m1, d0, d1 = build_collision(h1, baseline)
    r0 = query(io, m0)
    r1 = query(io, m1)
    t1_trunc_0, t2_0 = r0
    t1_trunc_1, t2_1 = r1
    h2 = recover_h2(d0, d1, t2_0, t2_1)

    mask2 = t2_0 ^ ghash_message(h2, m0)
    forged_tag2 = ghash_message(h2, GETTAG) ^ mask2

    out = forge(io, m0, forged_tag2)
    print("flag: ",out)
    io.close()
    return 'no' not in out


for i in range(10):
    print(f" attempt {i + 1}")
    if attempt():
        break
