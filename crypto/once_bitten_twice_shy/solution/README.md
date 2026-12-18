## Once Bitten, Twice Shy

### TL;DR
> The challenge leaks only the LSB of 91 consecutive 90-bit LCG states over a prime modulus $n$, with a 45-second timeout. This is directly a 1-bit Hidden Number Problem (HNP) instance. Since the HNP sits very slightly above the Gaussian Heuristic, LLL and BKZ alone cannot recover the secret vector. Instead, we use progressive BKZ followed by **G6K lattice sieving** and a fast vectorized database filter to catch the target vector within the 45-second window.

### Challenge Overview

In `chall.py`, we are given public parameters $(n, a, b)$ and a list `hs` of 91 single-bit outputs:

* $n$ and the secret seed $s_0$ are independent random 90-bit primes ($2^{89} < n, s_0 < 2^{90}$).
* The LCG advances via $s_i \equiv a s_{i-1} + b \pmod{n}$ for $i = 1, 2, \dots, 91$.
* Only the least significant bit of each state is published:

```math
b_i = s_i \bmod 2 \in \lbrace 0, 1 \rbrace, \qquad i = 1, 2, \dots, 91
```

Unlike `One Bit Away`, there are no group elements to exploit homomorphically. We strictly receive 1 bit of information per state, and the server enforces a 45-second timeout.

### Mathematical Derivation

#### Unrolling the LCG

Because the LCG transition $s_i \equiv a s_{i-1} + b \pmod{n}$ is affine, every state is a linear function of the secret seed $s_0$:

```math
s_i \equiv A_i s_0 + C_i \pmod{n}
```

where the public coefficients $(A_i, C_i)$ follow the recurrences:

```math
\begin{aligned}
A_1 &= a, \qquad A_{i+1} = (a A_i) \bmod n \\
C_1 &= b, \qquad C_{i+1} = (a C_i + b) \bmod n
\end{aligned}
```

---

#### Shaving 2 Bits of Entropy from $s_0$

Every bit of secret entropy we eliminate narrows the search space for $s_0$ and improves our lattice gap. Since $s_0$ is generated with `getPrime(90)`, we know two things for free: its MSB is $1$ ($2^{89} < s_0 < 2^{90}$), and its LSB is $1$ ($s_0$ is odd).

Therefore, $s_0$ lies on the odd integers in $[2^{89} + 1, \; 2^{90} - 1]$. Centering around the odd midpoint $s_{\mathrm{mid}} = 2^{89} + 2^{88} + 1$, we can rewrite the unknown seed as:

```math
s_0 = s_{\mathrm{mid}} + 2 x', \qquad \lvert x' \rvert \le H = 2^{87}
```

This shrinks the unknown variable's magnitude by a factor of $4$ (from $\sim 2^{89}$ to $\le 2^{87}$), letting us scale up its lattice column weight by $4\times$ and raising the Gaussian Heuristic relative to our target vector.

---

#### Converting LSB Leaks into Centered HNP Errors

Knowing the parity bit $b_i = s_i \bmod 2$ lets us write each state as:

```math
s_i = 2 q_i + b_i, \qquad q_i = \left\lfloor \frac{s_i}{2} \right\rfloor \in \left[0, \; \frac{n-1}{2}\right]
```

Substituting $s_i = 2 q_i + b_i$ and $s_0 = s_{\mathrm{mid}} + 2 x'$ into the unrolled LCG relation gives:

```math
2 q_i + b_i \equiv A_i (s_{\mathrm{mid}} + 2 x') + C_i \pmod{n}
```

Because $n$ is an odd prime, $2^{-1} \bmod n$ exists. Rearranging and multiplying both sides by $2^{-1} \bmod n$ eliminates the factor of $2$:

```math
q_i \equiv A_i x' - u_i \pmod{n}, \qquad u_i = \big((b_i - A_i s_{\mathrm{mid}} - C_i) \cdot 2^{-1}\big) \bmod n
```

Right now, $q_i$ lies in $[0, n/2]$, which is off-center and has a root-mean-square (RMS) value of $\frac{n}{2\sqrt{3}}$. Shifting by $\delta = \lfloor n / 4 \rfloor$ centers the error around $0$:

```math
e_i = q_i - \delta \in \left[-\frac{n}{4}, \; \frac{n}{4}\right]
```

This single shift cuts the expected Euclidean length of the error vector in **half** (RMS drops from $\frac{n}{2\sqrt{3}}$ to $\frac{n}{4\sqrt{3}}$). Defining the public target $t_i = (u_i + \delta) \bmod n$, the congruence becomes:

```math
e_i \equiv A_i x' - t_i \pmod{n}
```

Equivalently, for each $i \in \lbrace 1, \dots, K \rbrace$, there exists an integer $k_i \in \mathbb{Z}$ such that:

```math
-k_i n - A_i x' + t_i = -e_i
```

---

#### Building the Lattice

Using $K$ outputs (we will choose $K = 86$, giving dimension $d = K + 2 = 88$), we embed these affine relations into a $d$-dimensional row lattice $\mathcal{L}(M)$:

```math
M = \begin{bmatrix}
S n & 0 & \cdots & 0 & 0 & 0 \\
0 & S n & \cdots & 0 & 0 & 0 \\
\vdots & \vdots & \ddots & \vdots & \vdots & \vdots \\
0 & 0 & \cdots & S n & 0 & 0 \\
S A_1 & S A_2 & \cdots & S A_K & W_x & 0 \\
S t_1 & S t_2 & \cdots & S t_K & 0 & W
\end{bmatrix}
=
\left[\begin{array}{c|cc}
S n \, I_K & \mathbf{0} & \mathbf{0} \\ \hline
S \mathbf{A} & W_x & 0 \\
S \mathbf{t} & 0 & W
\end{array}\right]
```

Multiplying $M$ by the integer coefficient vector $c = (-k_1, \dots, -k_K, \; -x', \; 1)$ produces our hidden target vector inside $\mathcal{L}(M)$:

```math
v = c M = (-S e_1, \; -S e_2, \; \dots, \; -S e_K, \; -W_x x', \; W) \in \mathcal{L}(M)
```

---

#### Choosing Weights

Every weight in $M$ is tuned so that all coordinates of $v$ contribute equally to its Euclidean norm without distorting the lattice volume.

First, we introduce an integer scaling factor $S = 128$. Without scaling, the ideal seed weight $\frac{n}{4H} = \frac{n}{2^{89}}$ falls in $(1, 2)$, so rounding it to an integer would introduce up to 33% distortion. Scaling the entire lattice by $S = 128$ places $W_x \in [128, 256]$, keeping rounding error below $0.4\%$.

Next, we pick the seed weight $W_x$ so that $\lvert W_x x' \rvert$ spans the exact same $[-Sn/4, \; Sn/4]$ interval as the error coordinates $-S e_i$:

```math
W_x = \mathrm{round}\left(\frac{S n}{4 H}\right)
```

Finally, each of the first $K + 1$ coordinates is approximately uniform on $[-Sn/4, \; Sn/4]$, giving variance $\sigma^2 = \frac{(Sn/4)^2}{3}$. Setting the Kannan embedding weight $W$ equal to this standard deviation balances $\det(\mathcal{L})^{1/d}$ against $\lVert v \rVert_2$:

```math
W = \mathrm{round}\left(\frac{S n}{4\sqrt{3}}\right) \approx \mathrm{round}\left(0.2886751346 \cdot \frac{S n}{2}\right)
```

---

#### Gaussian Heuristic Analysis & Why We Need G6K Sieving

Because $M$ is lower triangular, its determinant is the product of its diagonal entries:

```math
\det(\mathcal{L}) = (S n)^K \cdot W_x \cdot W \approx \frac{(S n)^d}{4\sqrt{3} \cdot 2^{89}}
```

Meanwhile, all $d = K + 2$ coordinates of $v$ have expected square $\frac{(Sn)^2}{48}$, giving an expected target norm of:

```math
\mathbb{E}\big[\lVert v \rVert_2\big] \approx \sqrt{d} \cdot \frac{S n}{4\sqrt{3}}
```

Comparing this against the Gaussian Heuristic $\mathrm{GH}(\mathcal{L}) = \frac{\Gamma(d/2 + 1)^{1/d}}{\sqrt{\pi}} \det(\mathcal{L})^{1/d}$ (where both $S$ and $n$ cancel out):

```math
\frac{\mathbb{E}\big[\lVert v \rVert_2\big]}{\mathrm{GH}(\mathcal{L})} \approx \frac{\sqrt{\pi d}}{4\sqrt{3} \cdot \Gamma(d/2 + 1)^{1/d}} \cdot \left(4\sqrt{3} \cdot 2^{89}\right)^{1/d}
```

Plugging in $d = 88$ ($K = 86$) yields:

```math
\frac{\mathbb{E}\big[\lVert v \rVert_2\big]}{\mathrm{GH}(\mathcal{L})} \approx 1.191
```

This ratio drives the entire solving strategy. Because $\lVert v \rVert_2 > \mathrm{GH}(\mathcal{L})$, our secret vector is **not** the unique shortest vector in $\mathcal{L}$—there are tens of thousands of shorter non-target lattice vectors, so LLL and BKZ alone will almost never surface $v$ in the reduced basis.

Lattice sieving algorithms like BGJ1 and BDGL get around this by maintaining a massive database of short lattice vectors filling the ball of radius $\sqrt{4/3} \cdot \mathrm{GH}(\mathcal{L}) \approx 1.155 \cdot \mathrm{GH}(\mathcal{L})$. Since $\lVert v \rVert_2$ is the norm of 87 independent uniform coordinates, it fluctuates across random instances with a standard deviation of $\sim 4.7\%$. Roughly **26%** of random instances naturally have $\lVert v \rVert_2 \le 1.155 \cdot \mathrm{GH}(\mathcal{L})$, landing $v$ (or $-v$) directly inside the sieve database.

Using all 91 bits ($d = 93$) would lower $\mathbb{E}[\lVert v \rVert_2 / \mathrm{GH}]$ to $\approx 1.145$ and increase the hit probability, but BDGL sieving scales exponentially ($\approx 2^{0.292 d}$, roughly $2.8\times$ slower for 5 extra dimensions) and blows past the 45-second timeout. Truncating the lattice to $K = 86$ ($d = 88$) keeps each attempt inside 45 seconds while still using all 91 bits of `hs` during candidate verification to eliminate false positives.

---

### Solving Pipeline & Optimizations

- Run LLL ($\delta = 0.99$) followed by progressive BKZ across block sizes $20 \to 30 \to 38$ to hand G6K a strong starting basis in a couple of seconds.
- Initialize G6K with `otf_lift=False` to skip intermediate Babai lifts during the ramp, since we only care about the full-dimension database at $\ell = 0$.
- Start with a 42D Gauss sieve and progressively `extend_left` down to $\ell = 0$ at a cheap ramp saturation (`0.14`), using BGJ1 up to 66D and BDGL from 66D to 88D.
- Once at full 88D ($\ell = 0$), saturate in two stages: first run BDGL to `saturation_ratio = 0.22` and scan the first 120k vectors (catching ~60% of hits early), then push in-place to `0.28` and scan up to 850k vectors if enough time remains.
- Stream G6K's basis-coefficient tuples $c \in \mathbb{Z}^{88}$ in chunks of 4096 into NumPy (`float32`/`float64`) and filter candidates with three fast BLAS checks:
  - $\lvert (c B)_{K+1} / W \rvert = 1$ for the Kannan embedding coordinate
  - $\lvert (c B)_K / (W_x H) \rvert \le 1$ for the seed bound
  - $\lvert (c B)_j / (S n) \rvert \le 0.25$ across the first 20 error coordinates
- For the few survivors, reconstruct exact integer $x'$, recover $s_0 = s_{\mathrm{mid}} + 2 x'$, verify against all 91 LCG parity bits, and check primality.
- Because lattice sieving is inherently probabilistic (both in whether a random instance's target norm lands inside the $\sqrt{4/3}\,\mathrm{GH}$ ball and in how BDGL populates the database), the solver succeeds in roughly 1 in 5 tries within 45 seconds at $d = 88$. Given more tries, the time needed per attempt can be reduced further by dropping to a smaller dimension ($d = 84$ or $86$) or lowering the final saturation.

[Solve script](solve.py)

**Flag**: `nite{g00d_b0y_fbdefc2343}`
