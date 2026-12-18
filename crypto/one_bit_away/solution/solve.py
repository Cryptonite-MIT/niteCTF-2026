from pwn import remote
from sage.all import ZZ, QQ, matrix, vector

# io = process(["python3", "chall.py"])
io = remote('onebitaway.challsa.nitectf.com', 1337)

vals = {}
while len(vals) < 5:
    line = io.recvline().decode().strip()
    if " = " in line:
        k, v = line.split(" = ", 1)
        vals[k] = eval(v)

n, a, b, p, hs = vals["n"], vals["a"], vals["b"], vals["p"], vals["hs"]
m = len(hs)
bits = n.bit_length()

A = [1]
B = [0]
for _ in range(m - 1):
    A.append((a * A[-1]) % n)
    B.append((a * B[-1] + b) % n)

M = matrix(ZZ, m, m)
M[0, 0] = n
for i in range(1, m):
    M[i, 0] = (-A[i]) % n
    M[i, i] = 1

U = M.LLL()

g_n = pow(2, n, p)
Y = []
for row in U.rows():
    u = [int(c) for c in row]

    T = 1
    for h, ui in zip(hs, u):
        if ui:
            T = (T * pow(h, ui, p)) % p

    C = sum(ui * bi for ui, bi in zip(u, B)) % n
    k_min = -sum(-ui for ui in u if ui < 0) - 1
    k_max = sum(ui for ui in u if ui > 0)

    cur = (pow(2, C, p) * pow(g_n, k_min, p)) % p
    for k in range(k_min, k_max + 1):
        if cur == T:
            Y.append(C + n * k)
            break
        cur = (cur * g_n) % p

x = U.change_ring(QQ).solve_right(vector(QQ, Y))
r = ((int(x[0]) - b) * pow(a, -1, n)) % n
s0 = r if r.bit_length() == bits else r + n

io.sendlineafter(b"s0 = ", str(s0).encode())
print(io.recvall().decode().strip())

