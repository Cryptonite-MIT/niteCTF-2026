## One Bit Away

**Note**: *The solution outlined in this writeup is actually the unintended solution. The intended solution can be found in the writeup of `Once Bitten, Twice Shy`. The unintended solution was used by all the teams who solved the challenge unfortunately because of ai :/*

### TL;DR
> The challenge hides 91 consecutive 90-bit LCG states inside discrete logarithms $h_i \equiv 2^{s_{i+1}} \pmod{p}$ over a secure prime $p$. Because exponentiation in $\mathbb{F}_p^*$ is homomorphic from additive relations in the exponents to multiplicative relations in the group, we can use LLL to cancel the unknown seed modulo $n$, recover 91 exact integer linear combinations of the states without solving a single discrete logarithm, and invert the resulting linear system in under a second.

### Challenge Overview

In `chall.py`, we are given public parameters $(n, a, b, p)$ and a list `hs` of $m = \text{BITS} + 1 = 91$ group elements:

* $n$ and the secret seed $s_0$ are independent random 90-bit primes ($2^{89} < n, s_0 < 2^{90}$).
* The LCG advances via $s_{i+1} \equiv a s_i + b \pmod{n}$, producing states $s_1, s_2, \dots, s_{91}$.
* Each output is published as $h_i = 2^{s_{i+1}} \bmod p$, where $p$ is a secure prime with no small subgroups.

We rename the 91 published states to $x_i = s_{i+1}$ for $i \in \lbrace 0, 1, \dots, 90 \rbrace$ just for cleaner indexing:

```math
h_i \equiv 2^{x_i} \pmod{p}, \qquad 0 \le x_i < n
```

### Mathematical Derivation

#### Unrolling the LCG into a Single Unknown

Because the LCG transition $x_{i+1} \equiv a x_i + b \pmod{n}$ is affine, repeated substitution expresses every state in terms of the first published state $x_0$ alone:

```math
\begin{aligned}
x_0 &\equiv x_0 \pmod{n} \\
x_1 &\equiv a x_0 + b \pmod{n} \\
x_2 &\equiv a^2 x_0 + ab + b \pmod{n} \\
x_3 &\equiv a^3 x_0 + a^2 b + ab + b \pmod{n} \\
&\;\;\vdots \\
x_i &\equiv A_i x_0 + B_i \pmod{n}
\end{aligned}
```

Here, $A_i$ and $B_i$ depend solely on the public parameters $(a, b, n)$ and satisfy the recurrences:

```math
\begin{aligned}
A_0 &= 1, \qquad A_{i+1} = (a A_i) \bmod n \\
B_0 &= 0, \qquad B_{i+1} = (a B_i + b) \bmod n
\end{aligned}
```

All 91 hidden exponents are now parameterized by a single unknown, $x_0$.

---

#### Eliminating $x_0$ with Integer Weights

Consider an integer weight vector $u = (u_0, u_1, \dots, u_{90}) \in \mathbb{Z}^{91}$ and define the **exact integer** linear combination:

```math
Y = \sum_{i=0}^{90} u_i x_i \in \mathbb{Z}
```

Reducing $Y$ modulo $n$ and substituting $x_i \equiv A_i x_0 + B_i \pmod{n}$ gives:

```math
Y \equiv \left(\sum_{i=0}^{90} u_i A_i\right) x_0 + \sum_{i=0}^{90} u_i B_i \pmod{n}
```

If we choose $u$ orthogonal to $A$ modulo $n$,

```math
\sum_{i=0}^{90} u_i A_i \equiv 0 \pmod{n} \tag{1}
```

then the unknown $x_0$ vanishes completely modulo $n$, leaving:

```math
Y \equiv C \pmod{n}, \qquad C = \left(\sum_{i=0}^{90} u_i B_i\right) \bmod n
```

Since $C \in [0, n)$ is completely known, $Y$ differs from $C$ by some integer multiple of $n$:

```math
Y = C + n k \qquad \text{for some } k \in \mathbb{Z} \tag{2}
```

---

#### Bounding the Unknown Quotient $k$

Every state $x_i$ is reduced modulo $n$, so $0 \le x_i < n$. Applying the triangle inequality to $Y$ gives:

```math
\lvert Y \rvert = \left\lvert \sum_{i=0}^{90} u_i x_i \right\rvert \le \sum_{i=0}^{90} \lvert u_i \rvert \, x_i < n \sum_{i=0}^{90} \lvert u_i \rvert = n \lVert u \rVert_1
```

Solving $(2)$ for $k$ and using $0 \le C < n$:

```math
\lvert k \rvert = \frac{\lvert Y - C \rvert}{n} \le \frac{\lvert Y \rvert + C}{n} < \frac{n \lVert u \rVert_1 + n}{n} = \lVert u \rVert_1 + 1 \tag{3}
```

If we find weight vectors $u$ with small $\ell_1$ norm $\lVert u \rVert_1$, then $k$ is trapped in a tiny interval of only a few dozen integers.

---

#### Finding Short Weight Vectors with LLL

The set of all integer vectors $u \in \mathbb{Z}^{91}$ satisfying $(1)$ forms a 91-dimensional kernel lattice:

```math
\mathcal{L} = \left\lbrace u \in \mathbb{Z}^{91} \;\middle|\; \sum_{i=0}^{90} u_i A_i \equiv 0 \pmod{n} \right\rbrace
```

Because $A_0 = 1$, a full-rank row basis $B \in \mathbb{Z}^{91 \times 91}$ for $\mathcal{L}$ is directly constructed as:

```math
B = \begin{bmatrix}
n & 0 & 0 & 0 & \cdots & 0 \\
-A_1 \bmod n & 1 & 0 & 0 & \cdots & 0 \\
-A_2 \bmod n & 0 & 1 & 0 & \cdots & 0 \\
-A_3 \bmod n & 0 & 0 & 1 & \cdots & 0 \\
\vdots & \vdots & \vdots & \vdots & \ddots & \vdots \\
-A_{90} \bmod n & 0 & 0 & 0 & \cdots & 1
\end{bmatrix}
=
\left[\begin{array}{c|c}
n & \mathbf{0}_{1 \times 90} \\ \hline
-\mathbf{A}_{1..90} \bmod n & I_{90}
\end{array}\right]
```

Every row lies in $\mathcal{L}$:

* **Row $0$:** $n \cdot A_0 = n \equiv 0 \pmod{n}$.
* **Row $i \ge 1$:** $(-A_i) \cdot A_0 + 1 \cdot A_i = -A_i + A_i = 0 \equiv 0 \pmod{n}$.

Since $B$ is lower triangular, its determinant is simply:

```math
\det(\mathcal{L}) = \det(B) = n \approx 2^{90}
```

In dimension $m = 91$, the normalized lattice volume is smaller than $2$:

```math
\det(\mathcal{L})^{1/m} = n^{1/91} \approx 2^{90/91} < 2
```

Running LLL on $B$ produces a reduced basis $U$ of 91 linearly independent short rows $u^{(1)}, u^{(2)}, \dots, u^{(91)} \in \mathbb{Z}^{91}$ whose entries are tiny integers (mostly $0, \pm 1, \pm 2$), keeping every $\lVert u^{(j)} \rVert_1$ very small.

---

#### Recovering Exact $Y_j$ Inside $\mathbb{F}_p^*$ Without Discrete Log

Even though we cannot compute $x_i = \log_2(h_i) \bmod p$, exponentiation is homomorphic: linear combinations in the exponent become products of powers in $\mathbb{F}_p^*$.

For each reduced row $u^{(j)}$ ($j = 1, \dots, 91$), compute:

```math
T_j = \prod_{i=0}^{90} h_i^{u_i^{(j)}} \bmod p \equiv 2^{\sum_{i=0}^{90} u_i^{(j)} x_i} \equiv 2^{Y_j} \pmod{p}
```

Negative weights $u_i^{(j)} < 0$ simply use the modular inverse $h_i^{-1} \bmod p$.

We then sweep $k$ over the small interval from the previous step and test:

```math
Q_k \equiv 2^{C_j + n k} \equiv 2^{C_j} \cdot (2^n)^k \pmod{p} \stackrel{?}{=} T_j
```

By precomputing $g_n = 2^n \bmod p$, stepping from $k$ to $k + 1$ costs just one modular multiplication ($Q_{k+1} = Q_k \cdot g_n \bmod p$). Because $p$ is a secure prime with no small subgroups, $\mathrm{ord}_p(2)$ is huge and coprime to $n$ with overwhelming probability, ensuring the matching $k$ is unique. When $Q_k = T_j$, we have recovered the **exact integer** $Y_j = C_j + n k$ without solving any discrete logarithm.

---

#### Solving the Linear System & Lifting $s_0$

Collecting all 91 exact equations produces an integer linear system:

```math
U x = y
```

where:

```math
U = \begin{bmatrix}
u^{(1)} \\
u^{(2)} \\
\vdots \\
u^{(91)}
\end{bmatrix}, \qquad
x = \begin{bmatrix}
x_0 \\
x_1 \\
\vdots \\
x_{90}
\end{bmatrix}, \qquad
y = \begin{bmatrix}
Y_1 \\
Y_2 \\
\vdots \\
Y_{91}
\end{bmatrix}
```

Because LLL applies a unimodular transformation to $B$, $\lvert \det(U) \rvert = \lvert \det(B) \rvert = n \neq 0$, so $U$ is invertible over $\mathbb{Q}$ (and over $\mathbb{F}_q$ for any prime $q > n$, which yields $x_i$ directly since $0 \le x_i < n < q$). Solving the system gives:

```math
x = U^{-1} y
```

From $x_0 = s_1$, inverting the first LCG step $s_1 \equiv a s_0 + b \pmod{n}$ recovers $s_0 \bmod n$:

```math
r = (x_0 - b) \cdot a^{-1} \bmod n
```

Finally, lift $r$ to the 90-bit prime $s_0$. Since both $n$ and $s_0$ lie in $(2^{89}, 2^{90})$, we have $s_0 < 2n$, and the interval width $2^{89} < n$ means **exactly one** candidate $r + k \cdot n$ ($k \in \lbrace 0, 1 \rbrace$) has bit length 90:

* If $r$ already has 90 bits, then $s_0 = r$ (since $r + n > 2^{90}$).
* Otherwise, $s_0 = r + n$.

Combining everything into one closed-form expression:

```math
s_0 = \mathrm{lift}_{90\text{-bit prime}}\!\Big(\big((U^{-1} y)_0 - b\big) \cdot a^{-1} \bmod n\Big)
```

[Solve script](solve.py)

**Flag**: `nite{l3nstr4_l0v4sz_4nd_schn0rr_w4lk3d_s0_g6k_c0uld_run}`
