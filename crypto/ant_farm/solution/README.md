## Ant Farm

You connect and you're on a wiretap. Alice is calling Bob, and you're the one listening in. Here is what the line lets you do:

```
1) tap the line
2) intercept a transmission
3) place a call to bob
4) leave bob a voicemail
5) hang up
```

One call to `new_tap()` fires before the menu even shows up, seeding the first session. A tap builds three things at once: a DRBG stream, a pairing handshake, an ECDSA signing oracle. One generator feeds all three. And it is backdoored.

### The menu

#### 1) tap the line

This reseeds the whole session through `new_tap()` and hands back the two points the DRBG steps over, printed as `P` and `Q`:

```python
def new_tap():
    s = _sr.randint(1, p256 - 1)
    P, Q = gen_line()
    leaked = []
    for _ in range(3):
        s, o = step(s, P, Q); leaked.append(o >> 16)
    s, o4 = step(s, P, Q)
    _a = int.from_bytes(hashlib.sha256(o4.to_bytes(32,'big')).digest(), 'big') % FP or 1
    s, o5 = step(s, P, Q)
    keph = int.from_bytes(hashlib.sha256(o5.to_bytes(32,'big')).digest(), 'big') % ORD or 1
    G, B, shared = session(_a, dB, keph)
    key = hashlib.sha256(pack(shared)).digest()[:16]
    ct1 = AES.new(key, AES.MODE_CTR, nonce=b'\x00'*8).encrypt(f1)
    return s, P, Q, leaked, G, B, ct1
```

The pair `(P, Q)` comes from `gen_line()`, which lives in the private `secret.py` and never ships in the handout. From there on, every value the tap produces (the three leaks, the handshake, the ciphertext) is nothing more than the generator being stepped forward.

#### 2) intercept a transmission

You get back the three outputs the tap already computed, one per call, each labelled `out`. Not the full value, though. The server prints `o >> 16`, shaving off the bottom 16 bits before anything reaches you. Those two bytes are the "uncertainty" the description is talking about.

#### 3) place a call to bob

Flag half one lives here. Three values come back: the handshake points `G` and `B` (printed through `base_x` and `base_y`), and `ct`. That ciphertext is `f1` under AES-CTR, keyed from a shared secret you are not supposed to be able to reach.

#### 4) leave bob a voicemail

Flag half two is a signing oracle. Send a message, get an ECDSA signature back as `msg`, `r`, `s`:

```python
m = msg.strip().encode()
h = int.from_bytes(hashlib.sha256(m).digest(), 'big') % n256
s, oc = step(s, P, Q)
ck = oc >> KW
d_top = d2 >> ld
k = ((d_top << CW) + ck) % n256
if k == 0: continue
r = int((k * G256).xy()[0]) % n256
if r == 0: continue
sig = int(inverse_mod(k, n256) * (h + d2 * r) % n256)
```

The key `d2` doing the signing is the second flag half. You only get to use this twice, though: `SIG_LIMIT = 2`.

#### 5) hang up

Drops the line.

### The backdoor

The generator is a Dual_EC_DRBG:

```python
def step(state, P, Q):
    T = state * P
    s_next = int(T.xy()[0])
    R = s_next * Q
    return s_next, int(R.xy()[0])
```

Each step is two scalar multiplications on P-256. The state moves to `s_next = x(s·P)`, and the output is `out = x(s_next·Q)`. Two points, `P` and `Q`, and the whole thing turns on how they relate.

That relationship is the backdoor. `gen_line()` picks `Q` first, then makes `P` a small multiple of it: `P = e·Q` with `e` somewhere in `[2, 2^20]` (the same thing as `Q = e^-1·G`, `P = G`). In the original Dual_EC scandal, whoever generated the curve kept the scalar `d` with `Q = d·P` to themselves, and that one secret let them predict every output. Here the scalar is tiny, and worse, both points drop into your lap the moment you tap the line. So you just take it.

#### Recovering e

We have `P`, we have `Q`, and `e < 2^20`. Pulling it out is a discrete log, but over a 20-bit range that is nothing at all. BSGS returns it instantly:

```python
P, Q = E256(Px, Py), E256(Qx, Qy)
e = bsgs(Q, P, (2, 2**20), operation='+')
```

#### Marching the stream

Here is the predict-next trick that sinks Dual_EC. Take an output point `R_i = s_i·Q`; its x-coordinate `x(R_i)` is exactly what got printed. The next state falls straight out of it:

$$s_{i+1} = x(s_i \cdot P) = x(s_i \cdot e \cdot Q) = x(e \cdot (s_i \cdot Q)) = x(e \cdot R_i)$$

and so the next output point is `R_{i+1} = x(e·R_i)·Q`. One point in hand is enough to run the entire stream forward, and the only ingredient it needs is `e`:

```python
march = lambda R: int((e * R).xy()[0]) * Q
```

#### Recovering the stream from truncated outputs

There is a catch. Option 2 gave us `out >> 16`, not `x(R)` in full, so what we actually hold is the top bits of `R_1`'s x-coordinate, not a point on the curve. Sixteen bits are missing. We guess all of them, lift each candidate onto the curve, and keep whichever one marches forward into the next two leaks:

```python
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
```

Sixteen unknown bits, two further leaks to check them against. That is wildly over-determined, so the wrong guesses die at the first comparison and exactly one survives. With `R1` nailed down, we keep marching to reach the outputs the server spent on everything else:

```python
R2 = march(R1); R3 = march(R2); R4 = march(R3); R5 = march(R4); R6 = march(R5)
```

`R4` and `R5` are what `new_tap()` hashed into the curve parameter `a` and the handshake scalar `keph`. `R6` is the one the voicemail folds into `ck`. Running the same reductions ourselves:

```python
a = int.from_bytes(hashlib.sha256(int(R4.xy()[0]).to_bytes(32, 'big')).digest(), 'big') % FP or 1
keph = int.from_bytes(hashlib.sha256(int(R5.xy()[0]).to_bytes(32, 'big')).digest(), 'big') % ORD or 1
C = int(R6.xy()[0]) >> KW
```

Everything the session hid is ours now. Both halves come out of it.

### Flag half 1, the pairing handshake

The handshake is a pairing key exchange on a supersingular curve:

```python
def session(a, dB, keph):
    E, G = anchor(a)
    B = dB * G
    u = G.tate_pairing(warp(G), ORD, 2)
    shared = u ** ((dB * keph) % ORD)
    return G, B, shared
```

The curve is `y^2 = x^3 + a·x` over `GF(FP)`, and since `FP = 3 (mod 4)` it is supersingular with embedding degree 2. On its own a pairing of `G` with itself would be trivial, so `warp` applies the distortion map `phi(x, y) = (-x, i·y)` to push one argument out into `GF(FP^2)`:

```python
def warp(G):
    x, y = G.xy()
    return G.curve()(-x, _i * y)
```

The shared secret is

$$\text{shared} = e(G, \varphi(G))^{\,d_B \cdot k_{\text{eph}}}$$

and `f1` rides out encrypted under `sha256(pack(shared))`. We see `G` and `B = dB·G`, but never `dB` itself. That looks like a wall, right up until you lean on bilinearity, because `keph` already fell out of the DRBG crack:

$$e(B, \varphi(G))^{k_{\text{eph}}} = e(d_B G, \varphi(G))^{k_{\text{eph}}} = e(G, \varphi(G))^{\,d_B \cdot k_{\text{eph}}} = \text{shared}$$

The static secret `dB` slides out of `B` and into the exponent, so we never have to recover it. Rebuild the curve from the `a` we found, drop `G` and `B` onto it, redo the pairing, decrypt:

```python
Ec = EllipticCurve(_Fp2, [_Fp2(a), 0])
Gp, Bp = Ec(_Fp2(Gx), _Fp2(Gy)), Ec(_Fp2(Bx), _Fp2(By))
shared = Bp.tate_pairing(warp(Gp), ORD, 2) ** (keph % ORD)
f1 = AES.new(hashlib.sha256(pack(shared)).digest()[:16], AES.MODE_CTR, nonce=b'\x00'*8).decrypt(ct)
```

There is `f1`. None of it moves without `keph`, and `keph` only exists once the generator is broken, so you cannot touch the pairing half until the DRBG is already yours.

### Flag half 2, the half-half nonce

The voicemail signs with ECDSA over P-256, on a nonce that is part known and part secret. Three constants set the split:

```python
ld = 100
KW = 120 - ld
CW = 256 - KW
```

which puts `KW` at 20 and `CW` at 236. The secret `d2 = int(f2)` is 120 bits wide, and it is the flag half. Now look at how `k` gets built. Its bottom 236 bits are `ck`, the high bits of a DRBG output; after the crack we know that value outright, call it `C`. Its top 20 bits are `d_top = d2 >> 100`, which is literally the top of the signing key. So every signature quietly bleeds part of `d2` into the nonce.

Once `C` is known, a single signature is enough. Split `d2 = d_top·2^ld + d_bot` and expand the usual `s·k = h + d2·r (mod n)`:

$$s(d_{\text{top}} \cdot 2^{CW} + C) \equiv h + (d_{\text{top}} \cdot 2^{ld} + d_{\text{bot}}) \cdot r \pmod n$$

$$d_{\text{top}}(s \cdot 2^{CW} - r \cdot 2^{ld}) + d_{\text{bot}}(-r) \equiv h - sC \pmod n$$

What is left is one relation, `A·d_top + B·d_bot = E (mod n)`, with `A = s·2^CW - r·2^ld`, `B = -r`, `E = h - s·C`. Two unknowns, both small: `d_top < 2^20` and `d_bot < 2^100`. That is a hidden-number problem, and a 4x4 lattice settles it. The column weights are picked to balance the target so the short vector's nonzero entries all land near `2^120`:

```python
Kd, Kb, Ke = 1 << ld, 1 << KW, 1 << 120
rows = [[(s * pow(2, CW, n256) - r * pow(2, ld, n256)) % n256, Kd, 0, 0],
        [(-r) % n256, 0, Kb, 0],
        [n256, 0, 0, 0],
        [(h - s * C) % n256, 0, 0, Ke]]
for row in Matrix(ZZ, rows).LLL():
    for sgn in (1, -1):
        _, c1, c2, c3 = [sgn * int(v) for v in row]
        if abs(c3) != Ke or c1 % Kd or c2 % Kb: continue
        d = ((abs(c1) // Kd) << ld) + abs(c2) // Kb
        k = (((d >> ld) << CW) + C) % n256
        if 0 < d < Ke and k and inverse_mod(k, n256) * (h + d * r) % n256 == s:
            f2 = int(d).to_bytes(15, 'big')
```

LLL hands back the short vector. Read `d_top` and `d_bot` out of it, stitch `d2` back together, and confirm it by re-signing. `d2.to_bytes(15)` is `f2`.

So, pulling the whole thing together: one DRBG break with the backdoor scalar `e`, a lift of the truncated output, and a march down the stream recover `a`, `keph` and `C`. From there `keph` and bilinearity rebuild the shared secret and peel off `f1`, while `C` and a single signature feed the hidden-number lattice that gives up `f2`.

The flag:

```
nite{y0ur_rn6_b3l0n65_70_7h3m}
```
