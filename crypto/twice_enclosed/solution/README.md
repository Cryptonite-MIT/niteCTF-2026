## Twice Enclosed 

### challenge structure

- the challenge code uses AES ECB
- in GF^128 : GCM follows this, which is what the authentication is based off. Therefore squaring in linear (Frobenius)
- Uses GASH authentication tag:
  - splits your message into 16 byte bit blocks
  - computes each hash - compute h = AES_k(128 bit block of 0),
  - each block gets multiplied by a different power of h depending on its position to give Y (a equation) - just linear algebra
  - tag = Y xor AES_K(nonce)

  - The gash authentication tag is vulnerable to nonce reuse "forbidden attack" as its in AES GCM, xor our the  AES Nonce and you're just left with a polynomial in which you can solve for h. 

- This particular challenge has a chained nonce instead: `tag1 = GASH_h1(message) + mask1(fixed)` and `tag2 = GASH_h2(message) + mask2(tag1)`
- players are given truncated values of tag1 (4 bits) and the full tag2
- The goal is to forge a tag2 for one specific message: `b"i'll ask nicely, please give me the flag"`

- solution: recover h1 from truncated tag:
- because of frobenius' pick blocks which happen to be powers of 2, every querry gives a bunch of linear equaton in the 128 unkown bits of h1

### solution

- First we recover h1 from a tuncated tag. Each message block sits at some specific poistion and gets a fixed exponent of h1, for example, block 1 gets h1^n, block2 gets h1^(n-1)... and block n gets h1^2. (h1^1 is the fixed non controllable block appended)
- We pick a block whose exponent is a power of two, and change its value to some delta, keeping the others the same. This changes the hash output by exactly delta * h1^ (that power of two). 
- Thus we change the values at all powers of two, getting mutliple linear equations in h1. 
however we only have 4 bits of tag1, therefore each query to the oracle gives us 4 equations instead of 128 equations. Thus we query the oracle 128/4 = 32 times by randomizing the delta value each time, till we collect 128 such independent linear equations. Use `solve_right` in sage to solve this linear system of equations.
- Now that we know h1, we can choose two messages that differ only at two block  positions, plug it into the GASH formula to get identical full tag1 and thus identical secret nonce2. This forces noncce reuse and we can use the forbidden attack.
- we then use tag2, we can recover h2. The Linear equation we get has two solutions, h2 and h2 xor h1. Try both out.
- We can get AES_K(nonce) back by doing `tag2 xor GASH_h2(same message)`
- compute what the tag2 should be for the intended message `b"i'll ask nicely, please give me the flag"`, since we already have the correct AES_k(nonce). If not correct, we didn't choose the correct solution of the equation. Since its a 50/50 chance, a few retries should give the correct one.
