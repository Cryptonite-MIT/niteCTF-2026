import os
import time
from itertools import islice
import gmpy2
import numpy as np
from fpylll import BKZ, IntegerMatrix, LLL
from g6k import Siever, SieverParams
from g6k.siever import SaturationError
from pwn import process, remote

# Prevent BLAS/OpenMP threadpools from fighting G6K threads or deadlocking across fork().
os.environ["OPENBLAS_NUM_THREADS"] = "1"
os.environ["OMP_NUM_THREADS"] = "1"
os.environ["MKL_NUM_THREADS"] = "1"
os.environ["NUMEXPR_NUM_THREADS"] = "1"

def read_params(io):
    vals = {}
    while len(vals) < 4:
        line = io.recvline().decode().strip()
        if " = " in line:
            k, v = line.split(" = ", 1)
            if k in ("n", "a", "b", "hs"):
                vals[k] = eval(v)
    return vals["n"], vals["a"], vals["b"], vals["hs"]


def check_seed(x_unit, sign, half_width, s_mid, n, a, b, hs, checked):
    x_prime = -(sign * x_unit)
    if abs(x_prime) > half_width:
        return None

    seed = s_mid + 2 * x_prime
    if seed in checked or seed.bit_length() != n.bit_length():
        return None
    checked.add(seed)

    s = seed
    for bit in hs:
        s = (a * s + b) % n
        if (s & 1) != bit:
            return None
    return seed if gmpy2.is_prime(seed) else None


def scan_db(siever, start, stop, deadline, x_col, last_units, last_arr, x_arr, box_arr, dtype):
    db = islice(siever.itervalues(), start, stop)
    while time.monotonic() < deadline:
        chunk = list(islice(db, 4096))
        if not chunk:
            break
        coeffs = np.array(chunk, dtype=dtype)
        possible = np.flatnonzero(np.abs(np.abs(coeffs @ last_arr) - 1.0) < 0.01)
        if not possible.size:
            continue

        sub = coeffs[possible]
        mask = np.abs(sub @ x_arr) <= 1.001
        if not np.any(mask):
            continue
        possible, sub = possible[mask], sub[mask]

        mask = np.all(np.abs(sub @ box_arr) <= 0.251, axis=1)
        for idx in possible[mask]:
            coeff = chunk[idx]
            exact_sign = sum(c * u for c, u in zip(coeff, last_units))
            if abs(exact_sign) != 1:
                continue
            x_unit = sum(c * u for c, u in zip(coeff, x_col))
            yield x_unit, exact_sign


def solve_once(n, a, b, hs, deadline):
    bits = n.bit_length()
    dim = min(len(hs) + 2, 88)
    K = dim - 2
    scale = 128

    A, C = [], []
    currA, currC = a, b
    for _ in range(K):
        A.append(currA)
        C.append(currC)
        currA = (currA * a) % n
        currC = (currC * a + b) % n

    half_width = 1 << (bits - 3)
    s_mid = (1 << (bits - 1)) + (1 << (bits - 2)) + 1
    inv2 = pow(2, -1, n)
    delta = n // 4
    target = [(((hs[i] - A[i] * s_mid - C[i]) * inv2) + delta) % n for i in range(K)]

    W_x = max(1, round((scale * n) / (4 * half_width)))
    W = max(1, round((scale * n / 2) * 0.2886751346))

    M = IntegerMatrix(dim, dim)
    for j in range(K):
        M[j, j] = scale * n
        M[K, j] = scale * A[j]
        M[K + 1, j] = scale * target[j]
    M[K, K] = W_x
    M[K + 1, K + 1] = W

    LLL.reduction(M, delta=0.99)
    BKZ.reduction(M, BKZ.Param(block_size=20, max_loops=1, flags=BKZ.AUTO_ABORT))

    checked = set()
    for row in M:
        if abs(int(row[K + 1])) == W:
            found = check_seed(int(row[K]) // W_x, int(row[K + 1]) // W, half_width, s_mid, n, a, b, hs, checked)
            if found:
                return found

    params = SieverParams(
        threads=12,
        default_sieve="bdgl",
        otf_lift=False,
        reserved_n=dim,
        saturation_ratio=0.14,
        db_size_factor=3.2,
    )
    siever = Siever(M, params)
    siever.initialize_local(0, dim - 42, dim)
    siever(alg="gauss")

    while siever.l > 0:
        if time.monotonic() >= deadline:
            return None
        active = dim - siever.l
        if active < 66:
            step = 4
        elif active < 78:
            step = 3
        elif active < 84:
            step = 2
        else:
            step = 1
        siever.extend_left(min(step, siever.l))
        if siever.l == 0:
            break
        try:
            siever(alg="bgj1" if (dim - siever.l) < 66 else "bdgl")
        except SaturationError:
            pass

    B = siever.M.B
    scale_n = float(scale * n)
    x_bound = float(W_x * half_width)
    box_cols = min(20, K)

    x_col = [int(B[i, K]) // W_x for i in range(dim)]
    last_units = [int(B[i, K + 1]) // W for i in range(dim)]
    dtype = np.float64 if max(abs(u) for u in last_units) >= 10_000 else np.float32
    last_arr = np.array(last_units, dtype=dtype)
    x_arr = np.array([int(B[i, K]) / x_bound for i in range(dim)], dtype=dtype)
    box_arr = np.array([[int(B[i, j]) / scale_n for j in range(box_cols)] for i in range(dim)], dtype=dtype)

    ran_028 = False
    for sat, cap, reserve in ((0.22, 120_000, 1.0), (0.28, 850_000, 8.0)):
        if time.monotonic() >= deadline - reserve:
            break
        siever.params = siever.params.new(saturation_ratio=sat)
        try:
            siever(alg="bdgl")
        except SaturationError:
            pass
        ran_028 = sat == 0.28

        for x_unit, sign in scan_db(siever, 0, cap, deadline, x_col, last_units, last_arr, x_arr, box_arr, dtype):
            found = check_seed(x_unit, sign, half_width, s_mid, n, a, b, hs, checked)
            if found:
                return found

    if not ran_028 and time.monotonic() < deadline - 0.3:
        for x_unit, sign in scan_db(siever, 120_000, 850_000, deadline, x_col, last_units, last_arr, x_arr, box_arr, dtype):
            found = check_seed(x_unit, sign, half_width, s_mid, n, a, b, hs, checked)
            if found:
                return found

    for row in siever.M.B:
        if abs(int(row[K + 1])) == W:
            found = check_seed(int(row[K]) // W_x, int(row[K + 1]) // W, half_width, s_mid, n, a, b, hs, checked)
            if found:
                return found

    return None


attempt = 0
while True:
    attempt += 1
    # io = process(["python3", "-u", "chall.py"])
    io = remote("oncebittentwiceshy.challsb.nitectf.com", 1337, ssl=True)

    t0 = time.monotonic()
    n, a, b, hs = read_params(io)
    s0 = solve_once(n, a, b, hs, t0 + 44.5)
    dt = time.monotonic() - t0

    if s0 is None:
        print(f"[attempt {attempt}] miss ({dt:.1f}s)")
        io.close()
        continue

    io.sendlineafter(b"s0 = ", str(s0).encode())
    resp = io.recvall().decode().strip()
    io.close()

    if "Time's up!" in resp or "Better luck" in resp:
        print(f"[attempt {attempt}] expired ({dt:.1f}s)")
        continue

    print(f"[attempt {attempt}] HIT in {dt:.1f}s | s0 = {s0}")
    print(resp)
    break
