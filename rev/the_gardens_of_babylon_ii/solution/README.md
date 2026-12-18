## The Gardens of Babylon II

Connecting gives you a big red Dahaka and then `N26-Z alien speedrun. Type HELP.`

```
└─$ ncat --ssl thegardensofbabylonii.challsa.etin4040tpyrc.win 1337
...
N26-Z alien speedrun. Type HELP.
HELP
N26-Z firmware family. Each instance is a firmware image (hex) for the same machine, but the
instruction encoding is re-randomized per instance. The firmware prints 'N26-Z READY\nKEY? ', reads a
32-byte key from the UART and prints WELCOME if it is right, else DENIED. Recover the key.
  PRACTICE <seed>        get the firmware for a practice seed (0..4294967295), unlimited
  CHECK <seed> <key>     check a practice key
  RUN                    6 fresh instances, 20 seconds each. Solve all of them for the flag.
Keys are sent as a line of 32 characters.
```

* `PRACTICE` gives you as many firmware images as you want, from seeds you pick.
* `CHECK` tells you `OK` or `NO` for a key on a practice seed. It's there so you can test your solver.
* `RUN` gives you six fresh images from seeds you never see, and you have to send back the right key for each within 20 seconds.

The help text also gives you the two most important facts in the whole challenge: the firmware contains harcoded strings, which is a major win because we can use them as a reference, and the behaviour of the machine is the same every time and only the encoding changes. Both of these points will be crutial to our analysis.

The first thing to do is pull twenty or so practice images and save them:

```python
from pwn import *

io = remote('thegardensofbabylonii.challsa.etin4040tpyrc.win', 1337, ssl=True)
io.recvuntil(b'Type HELP.\n')

for seed in range(20):
    io.sendline(f'PRACTICE {seed}'.encode())
    fw = io.recvline().split()[1].decode()
    open(f'fw_{seed}.hex', 'w').write(fw)
    print(seed, len(fw))
```

```
└─$ python3 grab.py
0 1512
1 1672
2 1622
3 1318
...
```

Around 1300 to 1700 hex characters each, so 5 to 7 thousand bits. Here's the start of seed 1:

```
FW a9d4ca9b52dab5482a9545a83512acd0aa97516acd3fa41fc00000000000000018df8637e18df8637e18df8637e...
```

Hmm, looks random at first but there's clearly structure in there. Long runs of zeros, then a short pattern repeated a bunch of times. But if you line up a few seeds, the repeats don't land on nibble or byte boundaries. 
That's another hint - that you're not looking at bytes at all. It's a bitstream.

**Known plaintext**

The firmware has to print `N26-Z READY\nKEY? `. The classic way to print a constant string is one "print this byte" instruction per character. So if you treat the image as one long MSB-first bit string, you'd expect to see the 8 bit ASCII codes of `N`, `2`, `6`, `-`, `Z` sitting at some fixed distance from each other, with the opcode in the gaps.

```python
for s in range(8, 48):
    for o in range(len(b)):
        if all(b[o+i*s : o+i*s+8] == format(ord(c), '08b') for i, c in enumerate('N26-Z')):
            print(s, o, b[:o])
```

you will see this pattern on every seed. `WELCOME`, `DENIED` and `KEY?` all show up too.

| seed | stride | the bits in front of each character |
|-----:|------:|------------------------------------|
| 0 | 14 | `011001` |
| 1 | 11 | `101` |
| 3 | 12 | `0010` |
| 5 | 13 | `11111` |

Couple of things to note here:
The program starts at bit 0, and **opcodes don't have a fixed length**. The print opcode is 6 bits on one seed and 3 on another. Fixed-width permutations don't do that. What does that is a prefix code, the same idea as a Huffman tree: no code is the start of another code, so the CPU always knows where an opcode ends.

Seed 3 is the nicest one to look at, because its print opcode is `0010` and 4 + 8 = 12 bits, which is exactly three hex digits:

```
24e 232 236 22d 25a 220 ...
 N   2   6   -   Z   (space)
```

**halt**

Decode forward from `WELCOME` and you get `WELCOME\n`, a few bits that aren't printed properly, then `DENIED\n`, a few more bits and then zero padding. 

There's only one instruction that makes sense after printing `WELCOME\n` and before the code for `DENIED`: **halt**. No operands, and a different code on every seed (`00000` on seed 3, `01100` on 14, `0011` on 16).

**The branch**

Something has to pick between `WELCOME` and `DENIED`. Work out the bit offset where the `DENIED` prints start, then look at the 16 bits right before `WELCOME`:

```
seed 3 : DENIED starts at bit 5178 = 0b0001010000111010
         16 bits before WELCOME     =   0001010000111010
```

We can notice that this stays the same on every seed. So jumps carry **absolute addresses, in bits**, as a 16 bit field, and the instruction right before `WELCOME` is a conditional branch to `DENIED`.

If you search each image for that 16 bit value, it appears exactly once. One branch, at the very end. So the whole key check has to be squashed into a single register before that jump. Keep that in mind for later, it'll makes the inversion easy.

This was done so that known strings give you the print opcode, and the jump target gives you an exact instruction boundary deep in the program. A crib and a fixed decode offset. Everything else I get by constraint propagation from those two.

**Reading the key**

Right after the banner, every seed has the same shape. Here's seed 3:

```
1110 001 0000...0000 (64 zeros)     <- 4 bit opcode, 3 bit register, 64 bit immediate
[100101000110001101] x 8            <- an 18 bit unit, repeated 8 times
010011 001 00000011                 <- ?
1110 011 0000...0000                <- same as the first line, different register
[100101000110011101] x 8
...
```

That block shows up 4 times. 4 x 8 = 32, which is the key length, so this is the code reading the key. There's then a 5th "load zero" on its own. A few things to pull out of it:

* **Load immediate** is `opcode, reg(3), imm(64)`. A 3 bit register field means 8 registers.
* The 8x unit is too long to be one instruction. The unit length changes per seed and two instructions with 3 to 6 bit opcodes plus 9 bits of operands between them gives you 15 to 21 bits. You could think of it as "read one byte from the UART into a temp register" and "`pack` the temp into the block's register".
* The instruction after the 8 units is `opcode, reg, imm8` with the block's register. The same register gets reused across blocks, so the value has to be put somewhere. That's a **store** to an 8 bit address. A bit later you'll find the matching **load**, with the same `reg, imm8` layout.

The 4 store addresses are random per seed (for seed 3 it is `0x03, 0x27, 0x37, 0x10`) and so are the register numbers. 
What doesn't change is the **operand order**: the pack is always `pack(block_reg, temp)` and never the other way round. Only the opcode codes are randomised, not the layouts. This one matters a lot, because it means once you know the layout of an instruction on one seed you know it on all of them.

If you brute for (load immediate length, read length, pack length) that needs 8 identical units, with the pack's fields equal to (block register, read register), pins these down for basically every seed. Some seeds might give two candidates. Keep both, the next steps will throw out the wrong one.

Coming to the check towards the end, the register zeroed by that 5th load-immediate (call it **Z**) is the same register the final branch tests, on every seed. So the tail is the classic pattern:

```
movi c, TARGET
xor  w, c        ; w ^= target, 0 only if equal
or   Z, w        ; collect
jnz  Z, DENIED
```

You can confirm it by searching back from the branch for a load immediate followed by three new opcodes with the layouts `[3,3] [3,3] [3,16]`. That gives one answer on nearly every seed, and as a bonus it kills the wrong candidates from the previous step.

**The middle**

From here on the programs are actually pretty different from seed to seed, because the key check itself is generated randomly. You can't line seeds up against each other anymore. But the code still comes out of a compiler, and compilers have habits. The ones you can spot:

1. **Copy, then work on the copy.** `mov y, x` and then a bunch of operations on `y`.
2. **Constant ops.** `movi c, K` followed by an `op w, c` with the `[3,3]` layout.
3. **xorshift.** `mov y, x`, then an op with layout `reg, imm6` on `y`, then `xor x, y`. That's `x ^= x >> k`, a shift with a 6 bit amount.
4. **Rotates.** Another `reg, imm6` op used straight on a value, sometimes twice in a row (`23` then `13`). A shift there would throw bits away, and the check has to stay invertible for the key to be unique, so this one is a rotate. The compiler splits some rotates in two just to be annoying.

The rounds themselves act like a Feistel network: take one 64 bit word, run a copy of it through 2 or 3 of {xor const, add const, mul const, rotate, xorshift}, xor the result into another word, store it back. 16 to 24 of those per instance.

Opcode bit patterns tell you nothing about meaning since they're random, but some meaning leaks out statistically. 
Eex: of the three `[3,3]` constant ops, one always gets odd constants. that's multiply. It has to be odd, otherwise it isn't invertible mod 2^64.

Some things you just can't tell apart from the image and are a real pain in the ass: `add K` and `sub -K` do the same thing, and from structure alone a left shift looks like a right shift. Thankfully you don't need to tell them apart because there's only a handful of combinations, and only the right one gives you the key wrapper `n26{}`

**Side Note**

The easy way out here would be to skip all the pattern stuff and just DFS: "assign codes to the unknown opcodes, with whatever layout until the image parses all the way to `WELCOME`". Unfortunately that won't work. A `[3,3]` op fits almost any bit string, so the first solution you get will probably garbage bytes.


**Inverting it**

You don't need z3 (you can use it, it's just slower per combination as per my testing). A small constraint propagator is enough:

1. Run the decoded program forward symbolically. Every instruction makes a node: bytes from the UART, constants, `op(a, b)`. ld and str just move nodes around a little memory map.
2. The final `jnz Z` gives you `Z == 0`.
3. Propagate until nothing changes:
   * `or(a, b) == 0` means `a == 0` and `b == 0`. This is the accumulator from the tail, and it turns the whole check into four `word ^ target == 0` constraints.
   * xor, add, sub with one side known: solve for the other.
   * mul by a known odd constant: multiply by its inverse mod 2^64.
   * rotate with a known result: rotate back.
   * xorshift `v = a ^ (a >> k)`: undo it by iterating `a = v ^ (a >> k)` until it settles.
4. Once the four input words are known, unpack them back into the 32 key bytes.

Every round is invertible, so this always reaches the inputs.

Your first full inversion will probably look something like:

```
nh1a{62ngstfur2ow519ybd7}zgo1e_p
```

Fully printable, and `CHECK` says `NO`. If it's printable,then you know the maths is right and only the byte placement is wrong. Flip each 8 byte word:

```
CHECK 9 n26{a1hno2ruftsg7dby915wp_e1ogz}   -> OK
```

The pack instruction shifts the register right by 8 and drops the new byte in at the top. After 8 reads, the first byte you typed ends up at the bottom. This is also where the key format falls into place:

`n26{` + 27 characters + `}`.

## Putting it all together

To finally build a (hopefully working) solver for one image:

- Find the print stride and opcode from the banner, find `WELCOME` and `DENIED`, take the halt code from the gap between them.
- Get load-immediate, read, pack and store as above. That gives you the 4 memory slots, Z, and where the interesting code starts. Keep every candidate.
- Walk the bits, known codes decode as normal. At an unknown spot, try a new code of 3 to 6 bits that has no prefix with the table and keeps the Kraft sum at or below 
- Give it a layout from a fixed budget:
   * one `[3,8]` (load), whose address has to be one of the 4 slots,
   * one `[3,16]` (the branch), which has to be `jnz Z, DENIED` and end **exactly** at `WELCOME`,
   * up to six `[3,3]` (mov, xor, or, add, sub, mul),
   * up to two `[3,6]` (shift, rotate).

   Hitting a read, pack, print or halt in the middle of the check means the branch is wrong, so prune. With all that, every seed I tried has exactly **one** parse.
- Try every way of assigning the `[3,3]` codes to {mov, xor, or, add, sub, mul} and the `[3,6]` codes to {shl, shr, rol, ror}. Invert each one, and keep the key that matches `n26\{[ -~]{27}\}`.

Once you had somewhat of a solveer script,you can run it against as many practice seeds as it takes you to have a general solver script that will decode the entire encoding for 6 random seeds, all under 20s. yikes.

```
└─$ python3 full.py 9
header ok, sols 1 0.5034325122833252
9 n26{a1hno2ruftsg7dby915wp_e1ogz} 1 2.3s
```

then the actual run is just a loop around it:

```python
from pwn import *
import time
from full import solve_fw

io = remote('thegardensofbabylonii.challsa.etin4040tpyrc.win', 1337, ssl=True)
io.recvuntil(b'Type HELP.\n')
io.sendline(b'RUN')

for _ in range(6):
    rnd = io.recvline().decode().strip()
    fw = io.recvline().split()[1].decode()
    t = time.time()
    key = solve_fw(fw, timeout=17)[0]
    io.sendline(key.encode())
    print(rnd, key, f'{time.time() - t:.1f}s', io.recvline().decode().strip())

print(io.recvall(timeout=3).decode())
```

```
└─$ python3 run.py
ROUND 1/6 timelimit 20s n26{vxwu4y6n0wam4xcb7nkx7mso3u0} 2.4s OK
ROUND 2/6 timelimit 20s n26{7m7y2gew2sm8l2h6jt4r5wu7jbl} 3.8s OK
ROUND 3/6 timelimit 20s n26{s14dl_ye1i93qa1_9ft8igb5t0y} 1.7s OK
ROUND 4/6 timelimit 20s n26{k0ti9u_gte2bc7t4dxagwq18ukr} 2.3s OK
ROUND 5/6 timelimit 20s n26{5ds296vm16sndfg6cbuf4ft_fsn} 1.6s OK
ROUND 6/6 timelimit 20s n26{50o7hpvpvj753c6u3xdl9wff3sz} 1.9s OK
(a very large, very red sword)
               T H E   D A H A K A   I S   S L A I N


FLAG nite{1_r34d_4_t0ngu3_th4t_d13d_w1th_m3}
```

---

## For the curious: 

You never needed the real names, but here they are. There are 17 opcodes with code lengths of 3 to 6 bits, shuffled per instance.

| what it does | real name | layout |
|---|---|---|
| print | `OUTI` | imm8 |
| read byte | `IN` | rd |
| load immediate | `LDI` | rd, imm64 |
| pack | `PACK` | rd, rs |
| copy | `MOV` | rd, rs |
| load / store | `LD` / `ST` | rd, a8 / rs, a8 |
| xor, or, add, sub, mul | `XOR` `OR` `ADD` `SUB` `MUL` | rd, rs |
| shift | `SHR` | rd, k6 |
| rotate | `ROL` | rd, k6 |
| branch | `JNZ` | rd, t16 |
| halt | `HALT` | none |
| ??? | `AND` | rd, rs |

`AND` is in every encoding table and never gets emitted, so you'll never see it in this build. Shifts are always right shifts and rotates are always left rotates. If your solver brute forced both directions, that wouldn't be ideal for an under 20s run.

**Flag:** `nite{1_r34d_4_t0ngu3_th4t_d13d_w1th_m3}`
