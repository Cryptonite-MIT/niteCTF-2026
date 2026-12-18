## Monolith

The challenge provides two binaries `worldgen` and `viewer` and a world file `chal.wrld`. 

The worldgen binary is used to generate a world with a 128 bit seed(which can be set or random) and the viewer renders these worlds.

![chal world on viewer](images/monolith.png)

To find the world seed, we need to first trace how it's used during generation. For this we decompile `worldgen`.

Analysing the main function in ida shows that the world struct is initialized in `sub_4027F0` and the seed is used in 3 main generation phases in `sub_400C50`, `sub_402230` and `sub_402B60`.
```c
v9 = (unsigned int)sub_4027F0(a1: &ptr) == 0;
  result = 1;
  if ( !v9 )
  {
    if ( (unsigned int)sub_400C50(a1: &ptr, a2: v8, a3: v7) == 0
      || (sub_402230(a1: &ptr, a2: v8, a3: v7), (unsigned int)sub_402B60(a1: &ptr, a2: v8, a3: v7) == 0)
      || (v11 = sub_404860(a1: a2[2], a2: &ptr)) == 0 )
    {
      v11 = 0;
      fwrite(ptr: "generation failed\n", size: 1u, n: 0x12u, s: stderr);
    }
    sub_402780(a1: &ptr);
    return v11 == 0;
  }
```

`sub_4027F0` defines the 80 byte world structure:
```c
*(_OWORD *)(a1 + 48) = 0;
*(_OWORD *)(a1 + 64) = 0;
v2 = calloc(nmemb: 0x40000u, size: 1u);
*(_QWORD *)a1 = v2;
v3 = v2;
v4 = calloc(nmemb: 0x40000u, size: 2u);
*(_QWORD *)(a1 + 8) = v4;
v15 = v4;
v5 = calloc(nmemb: 0x40000u, size: 2u);
*(_QWORD *)(a1 + 16) = v5;
v6 = v5;
v7 = calloc(nmemb: 0x40000u, size: 1u);
*(_QWORD *)(a1 + 24) = v7;
v8 = v7;
v9 = calloc(nmemb: 0x40000u, size: 1u);
*(_QWORD *)(a1 + 32) = v9;
v10 = v9;
v11 = calloc(nmemb: 0x40000u, size: 1u);
*(_DWORD *)(a1 + 72) = 0x80000;
*(_QWORD *)(a1 + 40) = v11;
v12 = v11;
v13 = calloc(nmemb: 0x80000u, size: 4u);
*(_QWORD *)(a1 + 56) = v13;
```

All the first pointers in the struct point to buffers of size 512x512 which matches the world size which can be seen in the viewer.

![world struct](images/world_struct.png)

### Layer Initialization
In `sub_400C50`, each of the 6 layers are initialized with a noise grid using `sub_400A50` which takes the arguments `seedlow`, `seedhigh`, `salt` and `ntiles`. 

It first initializes a tile grid of side `512/ntiles + 2`.
```c
*(_DWORD *)(a1 + 16) = ntiles;
v9 = 512 / ntiles + 2;
*(_DWORD *)(a1 + 8) = v9;
*(_DWORD *)(a1 + 12) = v9;
v10 = malloc(size: 2 * v9 * (unsigned __int64)v9);
```

It then uses a Siphash-2-d-128 implementation in `sub_402280` to derive the 128 bit state for this noise map from the master seed.

`sub_402530` actually has a parameter `a3` which is used to see if it should use the hash function or not. If it's divisible by 4 it doesn't calculate the hash but instead just xors with the salt and reduces mod $p$.
```c
if ( ((4 * a3) & 0xC) != 0 )
{
    v3 = sub_402280(a1, a2: *((__int64 *)&a1 + 1), a3: a2, a4: 0, a5: (4 * a3) & 0xC);
    *((_QWORD *)&a1 + 1) = v5;
}
else
{
    v3 = a2 ^ a1;
}
```

In this case since the parameter is 2 it always uses the hash function for the six layer grids.
```c
v11 = sub_402530(a1: seedlow, a2: seedhigh, a3: salt, a4: 2);
```
It then loops through each tile in the noise grid, gets a value from `sub_402720` and stores the top 16 bits in the noise grid tile. 
```c
v15[0] = v11;
LODWORD(v11) = *(_DWORD *)(a1 + 12) * *(_DWORD *)(a1 + 8);
v15[1] = v13;
if ( (int)v11 > 0 )
{
do
{
    *(_WORD *)(*(_QWORD *)a1 + 2 * v12) = (unsigned __int64)sub_402720(a1: (__int64)v15, a2: salt, a3: v12) >> 48;
    ++v12;
}
while ( *(_DWORD *)(a1 + 12) * *(_DWORD *)(a1 + 8) > (int)v12 );
}
```
`sub_402720` feeds the current state into an lcg defined in `sub_4025A0` and then passes the next state back into the hash function with the salt.

The main key takeaway from this part is that the seed is used in hash functions here which means we cannot use this part to recover it. If a function uses `sub_402530` with a parameter divisible by 4, it will skip `Siphash-2-d-128` completely and only use the lcg.

### Leak

Looking at the second phase, `sub_402230` loops over 5 structs of 40 bytes each from `unk_405700` to `unk_4057C8` and passes each one to `sub_401AE0`.
```c
v6 = (char *)&unk_405700;
do
{
  result = sub_401AE0(a1, a2: v6, a3: a2, a4: a3);
  v6 += 40;
}
while ( v6 != (char *)&unk_4057C8 );
```

Inside `sub_401AE0`, it forks a state with `sub_402530` using `*a2` as the salt and `*((unsigned int *)a2 + 2)` as the round parameter. When `(*((_DWORD *)a2 + 3) & 1) != 0`, it steps the raw lcg `sub_4025A0` once per iteration `i` across a 9x9 grid of 56x56 regions (`v39 = 56 * (i / 9)`, `v40 = 56 * (i % 9)`). The `(x, z)` offset inside each region is derived from `v65` which is not seed dependent. If `(*((_BYTE *)a2 + 12) & 8) != 0`, it skips hashing and stores the raw bottom 4 bits of the lcg output (`v36 & 0xF`) into `v8[5]`, along with the tile id `*((_BYTE *)a2 + 36)` into `*v8`:
```c
result = sub_402530(a1: a3, a2: a4, a3: *a2, a4: *((unsigned int *)a2 + 2));
...
v36 = sub_4025A0(a1: v72);
v38 = v37;
v39 = 56 * ((unsigned int)i / 9);
v40 = 56 * ((unsigned int)i % 9);
...
if ( (*((_BYTE *)a2 + 12) & 8) == 0 )
  v67 = sub_402280(a1: v36, a2: v38, a3: *a2, a4: i, a5: 4) & 0xF;
else
  v67 = v36 & 0xF;
...
*v18 = v42;
result = v8[5];
*(_BYTE *)(result + v17) = v67;
```

So we have to find an entry in `unk_405700` where the hash function is not called. Here the 4th entry with tile id `18` has:
- salt `0x9b4c2e17a083d5f1` 
- round parameter `4`(which is what we are looking for to bypass the hash rounds)
- 81 iterations (9x9 grid) capped at 44 placed structures

All the other entries have round parameters not divisible by 4, so their states are hashed and can't be reversed back to the master seed. So every structure of the 4th entry leaks 4 bits of information of the state. 

### Leak extraction

Next we need to see how the save file works which can be seen in `sub_404860` where the world is written to the file.

`sub_404860` packs the world into a buffer and compresses it with `compress2`(same as zlib), prefixing it with a 4-byte little-endian uncompressed length: `5 * edit_count + 524292`:
```c
memcpy(dest: v6, src: *(const void **)(a2 + 24), n: 0x40000u);
memcpy(dest: v6 + 0x10000, src: *(const void **)(a2 + 32), n: 0x40000u);
v7 = *(const void **)(a2 + 48);
v6[0x20000] = v2;
```
So after decompressing `data[4:]`, we get `0x40000` bytes of surface y values, `0x40000` bytes of surface block ids, a 4-byte little-endian `edit_count`, and then 5-byte block edits where `coordkey = y + 96 * (x + 512 * z)`.

In `sub_402B60`, the switch at the end places the 3D blocks for each structure tile, clamping the base height `v88` to at least `42` since thats sea level which can be verified in the viewer. In `case 18`, it reads `v276 = *(_BYTE *)(v84[5] + j + 513)` and encodes the 4 bits into two visible features of the structure:
```c
v42 = sub_402910(
        a1: v93,
        a2: (unsigned int)(dword_405800[v276 & 3] + v309),
        a3: (unsigned int)(v89 + 2),
        a4: dword_4057F0[v276 & 3] + v252,
        a5: 0);
if ( v42 != 0 )
{
  v101 = v89 + 2;
  while ( 1 )
  {
    v42 = sub_402910(a1: v93, a2: (unsigned int)v309, a3: v101, a4: v252, a5: 15);
    if ( v42 == 0 )
      break;
    if ( ++v101 == v89 + ((v276 >> 2) & 3) + 5 )
    {
      v102 = v89 + 2 + (unsigned int)(unsigned __int8)(((v276 >> 2) & 3) + 3);
      goto LABEL_99;
    }
  }
}
```
Low 2 bits are used to find which of the 4 cardinal neighbors at `base_y + 2` has block `0` (air) instead of block `15`. Reading `dword_405800` and `dword_4057F0` gives the order `[(0, -1), (1, 0), (0, 1), (-1, 0)]`.

High 2 bits are used to find the height of the central block:`y = base_y + 2 + pillar_h`, where `pillar_h = 3 + ((v276 >> 2) & 3)`.

Since each structure sits at an offset in `[12, 43]` inside its 56x56 cell, its region index is `i = (z // 56) * 9 + (x // 56)`, which tells us the exact lcg step `i + 1`.

### Seed Recovery

Decompiling `sub_4025A0` gives the 128-bit lcg parameters $s_{n+1} = (a \cdot s_n + b) \bmod p$:
```c
v5 = (__PAIR128__(0x2D358DCCAA6C78A5LL, 0x9B6E5D1F3A7C4B21LL) * __PAIR128__(v2, *a1)) >> 64;
if ( __PAIR128__(-1, -160) >= v10 )
{
  if ( __PAIR128__(0xEBFA848108987EB0LL, 0xA7AE0BD2B36A8033LL) < v10 )
  {
    *(_QWORD *)&v15 = 0x5851F42D4C957FCCLL; 
    *((_QWORD *)&v15 + 1) = 0x14057B7EF767814FLL;
    ...
  }
}
*(_QWORD *)&v13 = 0x5851F42D4C957F2DLL;
*((_QWORD *)&v13 + 1) = 0x14057B7EF767814FLL;
```
- $p = 2^{128} - 159$
- $a = \text{0x2D358DCCAA6C78A59B6E5D1F3A7C4B21}$
- $b = \text{0x14057B7EF767814F5851F42D4C957F2D}$

So now that we have the outputs of the truncated LCG, we use a standard attack by creating a kannan's embedding for the hnp problem to recover the initial lcg state.

Finally, since `sub_402530` set $s_0 = (\text{seed} \oplus \text{salt}) \bmod p$, we check both `s0` and `s0 + p` (if $< 2^{128}$) and xor with `0x9b4c2e17a083d5f1` to recover the 128-bit master seed.

[Solve script](solve.py)

flag: `nite{2ba87cda024ebde7d61c00e402f00280}`
