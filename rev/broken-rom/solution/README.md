## Broken Rom

This challenge was basically meant to be a brute space reduction problem. Unfortunately, due to some oversights when building the challenge, it was abit too sloppable :(

The player is provided with 5 files: `brokenrom.nte  CHALLENGE.md  corrupt  flag.sha256  vm`

`vm` and `corrupt` are two ELF files which have been compiled with gcc -O1 and then stripped. `flag.sha256` holds the sha256 hash of the flag, `CHALLENGE.md` is a brief description of the challenge. `brokenrom.nte` is the corrupted rom that the player is supposed to repair.

The challenge has 3-ish stages to solving it:

- The player is supposed to start off by reversing the rom layout, the corruption and then eventually do a brute force on a limited search space to uncorrupt the rom.

- Then, the player is supposed to reverse engineer the vm, study how its architecture works and how it interprets the opcode and then figure out what the rom does and how it encrypts the flag into an encflag file.

- Then, to obtain the flag, the player is supposed to use what they learned to do another smaller bruteforce to find the time seed when the rom was executed and obtain the flag back from the bit flip masks.

This is what the rom structure looks like:

| magic header | SHA-256 checksum value | validator data | srand key | rom data |
| ------------ | ---------------------- | -------------- | --------- | -------- |
|   4 bytes    |         32 bytes       |     y bytes    |  4 bytes  |  x bytes |

When the vm program is run with the rom, it first checks the magic header against a constant value 'nite'. Then, it takes the sha 256 hash of the rom data and checks it against the SHA-256 hash in the rom. Then, it will pass the rom data through a custom algorithm to generate the validator data, and compare it with the stored validator data in the rom. Then, it will initialise the host prng with the srand key stored in the rom and will start executing the rom data.

The vm has 16 opcodes, 6 general purpose registers, a dedicated register to store an index into an array of file pointers, a flags register, a stack pointer register, an instruction pointer register and 256 bytes of ram. It also has 3 s-boxes which are used when executing the rom. Each s-box has 256 bytes. The vm has slots for 16 file pointers, 3 of which are reserved for stdin, stdout and stderr.

- When executing the bytecode stored in the rom data, it will pass the opcode through the opcode sbox, take mod 16 of the resultant value, and execute that.
- If any argument is a register, then it will pass it through the register sbox, take mod 16 and use that register.
- If the argument is a memory address in a register, then it will pass the value stored in the register through the memory sbox and use that address.

The vm program uses Knuths LCG as its prng. There are 2 seperate contexts of the prng which are used for the vm execution or within the vm when the rom uses random functions.

Now, I'll explain the validator data algorithm. Basically the way it works is that it will process the rom data 3 bytes at a time as follows:

- Suppose the rom data bytes are `A1 B1 C1 A2 B2 C2 A3 B3 C3 ...`. Then, for `A1, B1, C1` I basically just do mod 16, mod 16, mod 16 and store the resultant as 4 bits, 4 bits, 4 bits. So, 24 bits are compressed down to 12 bits and some data is lost.
- Then, for `A2, B2, C2`, I xor these 3 with the previous 3 and then do the mods so it will be 4 bits from `(A1 xor A2) mod 16`, 4 bits from `(B1 xor B2) mod 16` and 4 bits from `(C1 xor C2) mod 16`.
- And for `A3, B3, C3` it will be `(A2 xor A3) mod 16`, `(B2 xor B3) mod 16`, `(C2 xor C3) mod 16` and so on.

This gives us a relation between the length of the rom data(x) and the validator data(y) as: `y=x/2` however, we will also add some padding to the rom data if necessary to make sure that the validator data is byte aligned.

This way of making the validator data is lossy because of the mod math. So suppose if someone tried to remake the rom data from the validator data, then there would be multiple values that would create the same validator data. For example, `5, 21, 37, 53, 69, 85, 101, 117, 133, 149, 165, 181, 197, 213, 229 and 245` would all give the same validator data values.

Hence, for every 3 byte instruction reconstructed this way, you would have to brute through `16*16*16` posibilities.

Now this is how the corruption algorithm works:

Basically we take the `encflag` and we take a look at its binary representation:

|  binary  |
| -------- |
| 01000110 |
| 00010010 |
| 10010010 |
| 11100100 |
| 00111000 |
| 11111001 |
|    ...   |

We want to convert every byte of the encflag into three 3-bit numbers. For this, we will pad the ending of each byte by one 0 bit. This will make it so that every byte of the encflag corresponds to one byte of corruption in the rom.:


| 010 | 001 | 100 | 000 | 100 | 100 | 100 | 100 | 100 | 111 | 001 | 000 | ... |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
|  2  |  1  |  4  |  0  |  4  |  4  |  4  |  4  |  4  |  7  |  1  |  0  | ... |

Now, we can take each of these 3 bit values to actually be an index into a byte and take them 3 at a time, and do a bitflip at those indexes.

Suppose the rom data 0111 0101. let it be indexed from 7 to 0. Then we will flip the bits corresponding to 2, 1 and 4.

```
0 1 1 1   0 1 0 1
7 6 5 4   3 2 1 0
```

will become

```
0 1 1 0   0 0 1 1
7 6 5 4   3 2 1 0
```

then let the next byte in the rom data be 0101 1110. Then, we will flip the bits corresponding to 0, 4 and 4. Here, as you can see 4 is flipped twice so it returns to its original value.

```
0 1 0 1   1 1 1 0
7 6 5 4   3 2 1 0
```

will become

```
0 1 0 1   1 1 1 1
7 6 5 4   3 2 1 0
```

and so on...

In this manner, we corrupt `len(encflag)` bytes of the rom. then, for the rest of the rom, we do a FNV-1a hash of the flip masks obtained from the `encflag` file, and the resulting hash is used to seed a prng which is then used to corrupt the rest of the rom in a similar manner to how `encflag` was used.

For a byte `k`, the exact mask is built as:

```c
i0 = (k >> 5) & 7;
i1 = (k >> 2) & 7;
i2 = (k & 3) << 1;              // always even: 0, 2, 4 or 6

mask_of(k) = (1 << i0) ^ (1 << i1) ^ (1 << i2);
```

Once a player has derived all this from reversing the `vm` and `corrupt` binaries, they can start working on undoing the corruption on the rom. We can utilise the validator data to recover the low nibbles of the uncorrupted rom, say `xxxx 1110 xxxx 1001 xxxx 0110`. Then, we can compare it to the corrupted rom and see the number of bits that are flipped in the known bits, suppose `xxxx 1110 xxxx 1001 xxxx 0110` vs `1101 0111 1010 1101 1110 0110`. Based on the number of visible flips in each byte, we can make observations as follows:

```
#### 0 bits visibly flipped:
- Three unknown bits are flipped (4 possibilities)
- One unknown bit is flipped and any other bit is flipped twice (4 possibilities)

hence, 8 total possibilities

#### 1 bit visibly flipped:
- if the visible bit is 0 or 2:
    - Two unknown bits are flipped (6 possibilities)
    - Any bit is flipped twice
    hence, 7 total possibilities
- if the visible bit is 1 or 3:
    - Two unknown bits are flipped but one of them must be even (5 possibilities)
    - Any bit is flipped twice
    hence, 6 total possibilities

hence, 6 or 7 possibilities

#### 2 bits visibly flipped:
- if the visible bits are not 1 and 3:
    - Any one unknown bit is flipped (4 possibilities)
    hence, 4 total possibilities
- if the visible bits are 1 and 3:
    - The non visible bit flip is on an even index (2 possibilities)
    hence, 2 total possibilities

hence 2 or 4 possibilities

#### 3 bits visibly flipped:
- No unknown bit has been flipped (1 possibility)

hence, only 1 total possibility
```

Using this, the player can reduce the search space and attempt to brute for a rom that matches the stored SHA-256 hash in the packed rom.

However, I made an oversight and forgot to randomise the 3rd byte of single argument instructions. This meant that for any single argument instruction, the 3rd byte would be all zeroes in the fixed rom and the validator data. Hence, this can be used to extrapolate information and reduce the brute space further.

After this, the player is expected to reverse engineer the vm rom that they have repaired. This is what the vm architecture looks like:

```
instructions:
    0: mov r, v
    1: mov r, r
    2: shft r, r (2nd register has signed count, modded by register 1 length. -ve for left, +ve for right)
    3: peek r, [r]
    4: stor [r], r
    5: push r
    6: push v
    7: pop r
    8: add r, r
    9: inc r
    A: dec r
    B: mul r, r
    C: xor r, r
    D: cmp r, r
    E: jmp f, r(relative jumps only)
    F: syscall v

syscalls -> arguments passed through a, b, c, d, ...
    0: fopen: will close current fr if a file is already opened at that index, then will open file whose name is at memory address stored in `a`, mode will be decided by `b%3` (0:r, 1:w, 2:rw). fr will not close if it corresponds to stdin, stdout or stderr. slot of the opened file will be stored in a and fr.
    1: fread: memaddr in a, size in b, returns count in a
    2: fwrite: memaddr in a, size in b, returns count in a
    3: fclose: closes file opened in the index fr is set to and sets fr and a to 0
    4: srand: gets prng seed from abcd
    5: rand: writes next prng value in abcd
    6: exit: exits with exit code in a
    7: time: writes low 6 bytes of time(NULL) into abcdef

memory: 256 byte stack that grows downwards

registers: a, b, c, d, e, f, ab, cd, ef, abc, def, abcdef, fr, fl, sp, ip
rno.       0, 1, 2, 3, 4, 5,  6,  7,  8,   9,  10,     11, 12, 13, 14, 15
size:      1, 1, 1, 1, 1, 1,  2,  2,  2,   3,   3,      6,  4,  1,  1,  4

fr -> file register to store an index into an array of opened files
fl -> flags
sp -> stack pointer
ip -> instruction pointer

flags masks:
z = 0x1, l = 0x2, e = 0x4, g = 0x8
```

The way the 3 sboxes work is that they will be initialised using a fisher yates algorithm. Then, after every instruction, the opcode box, regbox and membox will be swapped around through all the 6 possible permutations in the following order:

```
| opcbox | regbox | membox |
|    0   |    1   |    2   |
|    0   |    2   |    1   |
|    1   |    0   |    2   |
|    1   |    2   |    0   |
|    2   |    0   |    1   |
|    2   |    1   |    0   |
```

once all the permutations have occured, all 3 sboxes will again be randomised using fisher yates algorithm. This makes it so that every instruction being executed is very dependent on the state of the machine at that point. To make jump statements work with this scheme, it utilises 3 slots after the jump instruction, i.e. the 9 bytes after the jump instruction itself, to store the prng state at the jump destination point which it uses to recreate the sboxes needed to be able to execute the correct instructions at that destination. The prng state is 8 bytes long and the last byte is padded with 0. If the jump is taken, it will use the saved prng state to recreate the s-boxes and jump to the destination. If the jump is not taken, it will just increment the instruction pointer by 4 to jump ahead of the metadata and resume execution.

There is also an antidebug function that runs after the S-boxes are first initialised in the main function but it is trivial to patch out or bypass. If the antidebug detects a debugger, then it will silently call the shuffle function which will make the s-boxes desync from the rom and random instructions to be executed instead of the actual program.

Now lets take a look at the rom itself:

It starts by calling the `time` syscall and shuffles around a, b, c and d while also xoring them with 'nite' as follows:

```text
a = t2 ^ 'i'
b = t0 ^ 'e'
c = t3 ^ 'n'
d = t1 ^ 't'
```

Then, it does srand with abcd. After this, it sets up the strings 'flag.txt\0' and 'encflag\0' in memory.

After this, it will build a 65 byte s-box using the rand syscall, cycling between storing a, b, c or d. It then opens the `flag.txt` and `encflag` files and reads the contents of `flag.txt` into memory.

Then, it passes the flag characters through the s-box. the flag has the following possible character space: `A-Z, a-z, 0-9, _, {, }`.

After passing through the s-boox, every result is xored with the previous result and this this gets stored in the memory reserved for storing `encflag`. When the whole flag has been processed, the final `encflag` file is written to storage.

Since the player has the fixed rom and the corrupted rom, they now know the bit flip masks that  were obtained from `encflag`. They also know that the flag has the format `nite{...}`. Since they know the transformation applied by the vm, they can attempt to brute for the prng seed that was used within the vm by generating the s-boxed and seeing which seed causes `'nite{'` to give the correct bitflip masks. Once the seed has been identified, the player and reconstruct the s-box and attempt to recreate the flag from the bitflip masks.

A reference solver is provided in `solve.c`. It does not use the single argument instruction simplification and was optimised using help from an llm. On my 7735hs, running on all 16 cores, it takes almost 30 minutes to obtain the flag.

#### Flag: `nite{Bru71n_4w4y}`
