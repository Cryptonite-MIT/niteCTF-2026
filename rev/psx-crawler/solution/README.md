## psx-crawler Solution
 
**Flag**: `nite{gta-vi_b4_ps-x_1n_n1t3}`

We are given a ps1 executable, opening it in PCSX-Redux and setting up the network for the same as described in the `README.md` we see that it's a top down game

On the surface it doesn't look like much is happening other than just movement and interaction in the game. Let's see what's inside it using IDA

### gameloop Subroutine

Opening the exe in IDA we see that the main game loop is in `sub_800107D4`

```c
  while ( 1 )
  {
    v12 = 0;
    if ( !*(_BYTE *)(v187 - 30496) )
    {
      v13 = v188[1];
      v14 = (v13 & 0xE0) == 64;
      v15 = v13 & 0xF0;
      if ( v14 || v15 == 112 )
      {
        v94 = (unsigned __int16)~*((_WORD *)v188 + 1);
        v12 = (v94 >> 4) & 1;
        if ( (~v188[2] & 0x40) != 0 )
          v12 |= 2u;
        if ( (~v188[2] & 0x80) != 0 )
          v12 |= 4u;
        if ( (~v188[2] & 0x20) != 0 )
          v12 |= 8u;
        if ( (v94 & 0x4000) != 0 )
          v12 |= 0x10u;
        if ( (v94 & 0x2000) != 0 )
          v12 |= 0x20u;
        if ( (~v188[2] & 8) != 0 )
          v12 |= 0x40u;
        if ( (v188[2] & 1) == 0 )
          v12 |= 0x800u;
        if ( (v94 & 0x400) != 0 )
          v12 |= 0x80u;
        if ( (v94 & 0x800) != 0 )
          v12 |= 0x100u;
        if ( (v94 & 0x100) != 0 )
          v12 |= 0x200u;
        if ( (v94 & 0x200) != 0 )
          v12 |= 0x400u;
      }
    }
    update_loop(&unk_800970A0, v12);
    if ( (unsigned __int8)byte_800970A4 != *(_DWORD *)(v16 - 32756) )
    {
      v17 = ((unsigned __int8)byte_800970A4 << 8) / 10;
      *(_DWORD *)(v16 - 32756) = (unsigned __int8)byte_800970A4;
      sub_80012430(v17);
    }
    v18 = (unsigned __int8)byte_800970A5 << 8;
    if ( (unsigned __int8)byte_800970A5 != *(_DWORD *)(v16 - 32760) )
    {
      *(_DWORD *)(v16 - 32760) = (unsigned __int8)byte_800970A5;
      sub_8001245C(v18 / 10);
    }
    while ( dequeue(&unk_800970A0, v167, &v166) )
      audio_handler(v167[0], v166);
    v19 = v181;
    v21 = 0;
    serial_handler(v181 - 30628, (unsigned __int8)byte_80098854);
    for ( i = v19 - 30628; byte_80098827; v20 = 2 )
    {
      byte_80098827 = 0;
      enqueue(i, 2);
    }
```

The above snippet shows how the game parses controller input and then passes on the main game state (`unk_800970A0`) to `update_loop` (`sub_80013070`)

Controller parsing happens in the following way:

- it builds a mask from each input
- the mapping follows from the standard PS1 pad layout
- v188 points at the pad buffer
- looking at the format from PSn00bSDK's pad API we can see that
> psxpad.h
```
typedef struct {
    uint8_t  stat;      // 0x00 = OK        -> v188[0]
    uint8_t  len_type;  // type<<4 | len    -> v188[1]
    uint16_t btn;       // active-low       -> v188[2], v188[3]
    ...
} PADTYPE;
```
- as for button masks we can see the following happening

| Pad Bit | Btn Constant | Remapped Bit for the btn |
| --- | --- | --- |
| 0 | PAD_SELECT | 11 |
| 3 | PAD_START | 6 |
| 4 | PAD_UP | 0 |
| 5 | PAD_RIGHT | 3 |
| 6 | PAD_DOWN | 1 |
| 7 | PAD_LEFT | 2 |
| 8 | PAD_L2 | 9 |
| 9 | PAD_R2 | 10 |
| 10 | PAD_L1 | 7 |
| 11 | PAD_R1 | 8 |
| 13 | PAD_CIRCLE | 5 |
| 14 | PAD_CROSS | 4 |

`update_loop` handles the per-frame game tick

### update_loop Subroutine

The following is what update is doing:

Sets up the LCG and stores the button press of current frame and then calls the fn at `80016090` - regs_mixer

```c
v7 = 1664525 * *(_DWORD *)(a1 + 6072);
v8 = *(_DWORD *)(a1 + 6016);
v9 = a1;
v10 = *(unsigned __int16 *)(a1 + 5954);
v11 = a2;
*(_WORD *)(a1 + 5954) = a2;                   // remember this frame's btn
*(_DWORD *)(a1 + 6016) = ++v8;                // frame counter
*(_DWORD *)(a1 + 6072) = v7 + a2 + 1013904223;// LCG step
v12 = a2 & ~v10;                              // newly pressed btn
regs_mixer((a2 << 16) ^ v8);
if ( sub_80015FB0() )
```

state_setter(idx, value) and prng(idx) are used to get and set values regarding the state so that we can't tamper with these values in the scratchpad ram directly using the debugger, if we follow the logic throughout the update_loop method we can identify the slot map of the state

```c
unsigned int __fastcall state_setter(int a1, int a2)
{
  int v2; // $gp
  unsigned int v3; // $v0
  unsigned int *v4; // $v1
  unsigned int v5; // $a0
  unsigned int result; // $v0

  v3 = (*(_DWORD *)(v2 - 32620) ^ *(_DWORD *)(v2 - 32616)) - 1640531527 * (a1 + 1);
  v4 = (unsigned int *)(4 * byte_800B0D84[a1] + 528482304);
  v5 = -1028477387 * ((-2048144789 * (HIWORD(v3) ^ v3)) ^ ((-2048144789 * (HIWORD(v3) ^ v3)) >> 13));
  result = HIWORD(v5) ^ a2 ^ v5;
  *v4 = result;
  return result;
}
```

```c
int __fastcall prng(int a1)
{
  int v1; // $gp
  unsigned int v2; // $v0
  unsigned int v3; // $v1

  v2 = (*(_DWORD *)(v1 - 32620) ^ *(_DWORD *)(v1 - 32616)) - 1640531527 * (a1 + 1);
  v3 = -1028477387 * ((-2048144789 * (HIWORD(v2) ^ v2)) ^ ((-2048144789 * (HIWORD(v2) ^ v2)) >> 13));
  return HIWORD(v3) ^ *(_DWORD *)(4 * byte_800B0D84[a1] + 0x1F800000) ^ v3;
}
```

The following snippets help us find out the slot map

> player HP
```c
v206 = prng(0) - v205;
if ( v206 < 0 ) v207 = 0;
state_setter(0, v207);
if ( v206 > 0 ) *(_WORD *)(v9 + 14) = 60;      // else: dead
```

> v205 above contained the contact dmg from the enemy
```c
v205 = prng(4);
```

> player x and player y
```c
  if ( v125 || (v138 = v12 & 0x10, v126) )
  {
    v325[0] = prng(2);
    v136 = prng(3);
    v137 = *(unsigned __int8 *)(v9 + 5944);
    v324[0] = v136;
    col_based_movement_resolver(v137, v325, v324, v125, v126, 2048, 1961);// checks for collision and makes sure that x and y change acc to the collision
    state_setter(2, v325[0]);                   // player x
    state_setter(3, v324[0]);                   // player y
    goto LABEL_182;
  }
```

> enemy HP
```c
v75 = (unsigned __int8 *)(v9 + 1816);     // end of enemy array
v76 = v9 + 24;                            // start of enemy array
v77 = 30;                                 // slot index starts at 30
do {
  ...
  v76 += 28;                              // next enemy record
  ++v77;                                  // next slot
} while ( v75 != (unsigned __int8 *)v76 );
```

> when new enemy is spawned their health starts at 300
```c
v99 = v326 + 30;
state_setter(v99, 300);
```

> enemy takes dmg from the weapon => weapon dmg
```c
v79 = prng(v77);
v80 = *(_BYTE *)(v78 + 20) ? v79 - prng(1) : v79 - 100;
state_setter(v77, v80);
if ( v80 <= 0 ) { ... *(_BYTE *)v76 = 0; }
```

> u key is also derived from last 12 stored inputs from v9+6044 and then stored in slots 6 through 13
```c
crypto_salt_derivn_(v9 + 6044, v324);
v272 = (unsigned __int8 *)v324;
v273 = 6;
do
{
  v274 = (v272[1] << 8) | (v272[2] << 16) | *v272 | (v272[3] << 24);
  v272 += 4;
  state_setter(v273++, v274);
}
while ( v325 != (_DWORD *)v272 );
```

> key[32] = HASH( "CRAWL-DIM-N1" || code[12] || salt[16] );
```c
int __fastcall crypto_salt_derivn_(int a1, int a2)
{
  _BYTE v5[40]; // [sp+18h] [-28h] BYREF

  memcpy(v5, "CRAWL-DIM-N1", 12);
  memcpy(&v5[12], a1, 12);
  memcpy(&v5[24], dword_80020310, 16);
  crypto_hash_engine(a2, 32, 0, 0, v5, 40);
  return memset(v5, 0, sizeof(v5));
}
```

> 14-29 is a sliding buffer for the last 16 inputs where current input goes in 29 and everything else is shifted to the next slot to accomadate it
```c
if ( *(_BYTE *)(v9 + 5944) || *(_BYTE *)(v9 + 6034) )
  goto LABEL_40;
v213 = take_btn_input_for_shifting_graveyard_markers(
         (unsigned __int8)v21,
         *(unsigned __int8 *)(v9 + 6075));
for ( i = 15; i != 30; ++i )
{
  v215 = prng(i);
  v216 = i - 1;
  state_setter(v216, v215);
}
state_setter(29, v213);
```
> fn at 8001630C does the shifting
```c
int __fastcall take_btn_input_for_shifting_graveyard_markers(char a1, char a2)
{
  return (unsigned __int8)(((1 << a1) - 1) & a2) | (unsigned __int8)(2 * a2);
}
```

| slot | what it stores |
| --- | --- |
| 0 | player HP |
| 1 | weapon dmg |
| 2, 3 | player x, player y |
| 4 | enemy contact dmg |
| 30-93 | enemy HP |
| 6-13 | derived key |
| 14-29 | last 16 inp buf |

We can also see that the last 12 inputs are being checked twice in the update_loop subroutine once using `eq_checker_0` (`sub_800166DC`) and once using `eq_checker` (`sub_80016590`). This looks like something similar to [Konami Code](https://en.wikipedia.org/wiki/Konami_Code) to me

> eq_checker_0
```c
BOOL __fastcall eq_checker_0(int a1)
{
  int v1; // $v1
  int v2; // $v0
  char v3; // $a1

  v1 = 0;
  LOBYTE(v2) = 0;
  do
  {
    v3 = *(_BYTE *)(a1 + v1) ^ *((_BYTE *)dword_80020304 + v1) ^ *((_BYTE *)dword_800202F8 + v1);
    ++v1;
    v2 = (unsigned __int8)(v2 | v3);
  }
  while ( v1 != 12 );
  return v2 == 0;
}
```

> eq_checker
```c
BOOL __fastcall eq_checker(int a1)
{
  int v1; // $v1
  int v2; // $v0
  char v3; // $a1

  v1 = 0;
  LOBYTE(v2) = 0;
  do
  {
    v3 = *(_BYTE *)(a1 + v1) ^ *((_BYTE *)dword_8002032C + v1) ^ *((_BYTE *)dword_80020320 + v1);
    ++v1;
    v2 = (unsigned __int8)(v2 | v3);
  }
  while ( v1 != 12 );
  return v2 == 0;
}
```

The key in slots 6...13 is also only set after the eq_checker_0 condition is passed

Both functions follow the layout that: input^A^B should be 0

Reversing these 2 functions gives us the required inputs / cheat code: 

| fn | A^B | cheat code | key presses |
| --- | --- | --- | --- |
| eq_checker_0 | dword_80020304 ^ dword_800202F8 | [6, 4, 1, 6, 1, 0, 0, 0, 4, 5, 1, 0] | Start, Cross, Down, Start, Down, Up, Up, Up, Cross, Circle, Down, Up |
| eq_checker | dword_8002032C ^ dword_80020320 | [3, 0, 0, 5, 0, 4, 5, 4, 2, 1, 2, 5] | Right, Up, Up, Circle, Up, Cross, Circle, Cross, Left, Down, Left, Circle |

Using the first cheat code in-game takes us to a different dimension/map with an enemy that just smites the life out of us because we do almost no damage to it currently

![cheat-code-dimension](./images/cheat-code-dim.png)

And using the second cheat code there brings us out of that dimension and wipes the key from the slots 6...13

The dimension is just `map #200` and the initial map we spawn at is `map #1`

If we notice the dialogue of the NPC in game, he says: "neither will you get to know what happens to the dead after they are killed", so let's try and kill the enemy we see in the secret room

### Invincibility and More Attack Damage

There are 2 ways to get invincibility and increased attack damage which are: patching and using the pcsx-redux debugger

**Method 1:** Patching

- We set the enemy contact dmg to zero i.e. state_setter(4, 3) -> state_setter(4, 0)

> before patch
```text
80012C60  01 00 04 24 02 80 11 3C  03 00 05 24 C8 57 00 0C 
```

> after changing 03 00 05 24 to 00 00 05 24
```text
80012C60  01 00 04 24 02 80 11 3C  00 00 05 24 C8 57 00 0C
```

- We need to find where in the update loop the pickup logic and state setting of at slot 1 is happening, and we find it at `LABEL_350`

```c
LABEL_350:
          v294 = 60 * *((unsigned __int16 *)&off_8001C534 + 8 * v279 + 7) / 1000;
          *(_BYTE *)(v9 + 5934) = 1;
          *(_BYTE *)(v9 + 5936) = 1;
          *(_BYTE *)(v9 + 5935) = v278;
          *(_BYTE *)(v9 + 5938) = 0;
          *(_DWORD *)(v9 + 5940) = 0;
          *(_BYTE *)(v9 + 5937) = v294 - 1;
          goto LABEL_190;
        }
      }
      v277 += 12;
    }
    while ( v278 < *(unsigned __int8 *)(v9 + 1864) );
  }
  if ( *(_BYTE *)(v9 + 1928)
    && (v276 - *(_DWORD *)(v9 + 1920)) * (__int64)(v276 - *(_DWORD *)(v9 + 1920))
     + (v275 - *(_DWORD *)(v9 + 1924)) * (__int64)(v275 - *(_DWORD *)(v9 + 1924)) < 16777217 )
  {
    *(_BYTE *)(v9 + 20) = 1;
    *(_BYTE *)(v9 + 1928) = 0;
    v320 = prng(5);
    state_setter(1, v320);
    v321 = *(unsigned __int8 *)(v9 + 5979);
    v322 = v321 + 1;
    if ( v321 < 0x10 )
    {
      v323 = ((_BYTE)v321 + *(_BYTE *)(v9 + 5978)) & 0xF;
      *(_BYTE *)(v9 + 5979) = v322;
      *(_BYTE *)(v9 + v323 + 5962) = 2;
      *(_WORD *)(v9 + 2 * (v323 + 2988) + 4) = 1000;
    }
    goto LABEL_190;
  }
  v281 = v9 + 1868;
  if ( !*(_BYTE *)(v9 + 1916) )
    goto LABEL_190;
  v282 = 0;
  while ( 2 )
  {
    if ( *(_BYTE *)(v281 + 8) )
    {
      ++v282;
```

- We set the attack dmg to max 

> before patch
```text
80015420  25 28 40 00 C8 57 00 0C  01 00 04 24 5B 17 02 92
```

> after changing 25 28 40 00 to ff 7f 05 24
```text
80015420  FF 7F 05 24 C8 57 00 0C  01 00 04 24 5B 17 02 92
```

**Method 2:** Using Debugger 

- To get invincibility, we can rewrite the max health into the memory at every frame

```lua
do local ffi = require("ffi") local mem = ffi.cast("uint8_t", PCS
X.getMemPtr()) function DrawImguiFrame() mem[0x0970AE] = 0xFF mem[0x0970AF] = 0x7F mem[0x0970B4] = 0x01 mem[0x0970B5] = 0x00 end end
```

- To increase attack, we can xor the initial attack value of the katana with 0x10000 to boost the attack power of the same without needing to mess around with actual values

```lua
do local ffi = require("ffi") local mem = ffi.cast("uint8_t", PCSX.getMemPtr()) local scr = ffi.cast("uint32_t*", PCSX.getScratchPtr()) local idx = mem[0x0B0D85] scr[idx] = bit.bxor(scr[idx], 0x10000) print("Boosted attack slot 1 at scratch index:", idx) end
```

Now, we can kill the enemies as well as not die, so let's do that.

After entering the hidden dimension, killing enemies, getting out of the dimension and going to the igloo as the description - "There was a graveyard where now there is an igloo." - suggest, we find this: 

![dead-enemies-in-igloo](./images/dead-enemies-in-igloo.png)

we can see that each keypress changes the orientation of dead enemies, we'll again need to inspect what is happening inside the game to make this happen and how n when these get fixed to a position

### Enemy Grave Transformations
 
Slots 14...29 was a sliding buffer for the last 16 inputs where current input goes in 29 and everything else is shifted to the next slot to accomadate it, we look at the logic around that to realise that these 

> checksum check for the 16 window bytes
```c
v219 = v323;
do
{
  *(_BYTE *)v219 = prng((int)v219 + 14 - (_DWORD)v323);
  v219 = (int *)((char *)v219 + 1);
}
while ( &v323[4] != v219 );
if ( checksum(v323) )
{
  v300 = *(unsigned __int8 *)(v9 + 5932);
  *(_BYTE *)(v9 + 6034) = 1;
  if ( v300 )
  {
    v301 = 16 * v300;
    v302 = (int *)(v9 + 1932);
    v303 = -134217727;
    v304 = 0x7FFFFFF;
    v305 = (int *)(v301 + v9 + 1932);
    v306 = -134217727;
    v307 = 0x7FFFFFF;
    do
    {
      v308 = *v302 >> 8;
      v309 = v302[1] >> 8;
      v302 += 4;
      if ( v308 < v307 )
        v307 = v308;
      if ( v306 < v308 )
        v306 = v308;
      if ( v309 < v304 )
        v304 = v309;
      if ( v303 < v309 )
        v303 = v309;
    }
    while ( v305 != v302 );
  }
  else
  {
    v307 = prng(2) >> 8;
    v304 = prng(3) >> 8;
    v303 = v304;
    v306 = v307;
  }
```

> checksum fn: sub_8001632C
```c
BOOL __fastcall checksum(unsigned int *a1)
{
  int *v1; // $a1
  unsigned int v2; // $a2
  unsigned int v3; // $t3
  unsigned int v4; // $a3
  unsigned int v5; // $t2
  int *v6; // $t0
  int *v7; // $v1
  int *v8; // $a0
  unsigned int v9; // $v0
  unsigned int v10; // $lo
  unsigned int v11; // $a0
  int v12; // $s0
  unsigned int v13; // $t7
  unsigned int v14; // $v0
  int v15; // $v1

  v1 = dword_80020370;
  v2 = *a1;
  v3 = a1[1];
  v4 = a1[2];
  v5 = a1[3];
  v6 = dword_80020358;
  while ( 1 )
  {
    v7 = &dword_8002037C[*((_BYTE *)v1 + 1) & 7];
    v8 = &dword_8002037C[*(_BYTE *)v1 & 7];
    v9 = ((unsigned __int8)(*((_BYTE *)v8 + 1) ^ *((_BYTE *)v7 + 1)) << 8)
       | ((unsigned __int8)(*((_BYTE *)v8 + 2) ^ *((_BYTE *)v7 + 2)) << 16)
       | (unsigned __int8)(*(_BYTE *)v8 ^ *(_BYTE *)v7)
       | ((*((unsigned __int8 *)v8 + 3) ^ *((unsigned __int8 *)v7 + 3)) << 24);
    v10 = *v6 * ((v9 + v2) ^ ((v9 + v2) >> 15));
    v11 = ((v9 ^ 0x5BD1E995) + v4) ^ (((v9 ^ 0x5BD1E995) + v4) >> 15);
    v12 = *v6 ^ 0x1000193;
    v1 = (int *)((char *)v1 + 2);
    v13 = (((v10 >> -((v9 >> 27) | 1)) | (v10 << ((v9 >> 27) | 1))) >> 12)
        ^ ((v10 >> -((v9 >> 27) | 1)) | (v10 << ((v9 >> 27) | 1)))
        ^ v3;
    ++v6;
    v3 = v4;
    v14 = ((v12 * v11) >> -(((v9 ^ 0x5BD1E995) >> 27) | 1)) | ((v12 * v11) << (((v9 ^ 0x5BD1E995) >> 27) | 1));
    v15 = (v14 >> 12) ^ v14 ^ v5;
    v5 = v2;
    if ( v1 == dword_8002037C )
      break;
    v4 = v15;
    v2 = v13;
  }
  return (v4 ^ 0x7EF60F9 | v2 ^ 0x6B1B4566 | v13 ^ 0x5AB461BB | v15 ^ 0x23A44C4A) == 0;
}
```

The checksum function loads 16 bytes

```c
v2 = *a1;      // a
v3 = a1[1];    // b
v4 = a1[2];    // c
v5 = a1[3];    // d
```

The loop exits when v1 == dword_8002037C and v1 starts with dword_80020370, it works on 2 bytes at a time soo

```text
(0x8002037C - 0x80020370) / 2 = 6
```

there are 6 rounds of transformations

v6 walks the 6 round constants at 0x80020358, so K[r] is *v6 in round r. P is a byte array and T is a dword table. Each round takes two selector bytes from P, masks each with & 7, and XORs the two T entries:

```c
v7 = &dword_8002037C[*((_BYTE *)v1 + 1) & 7];   // T[P[2r+1] & 7]
v8 = &dword_8002037C[*(_BYTE *)v1 & 7];         // T[P[2r]   & 7]
v9 = (v8 byte0 ^ v7 byte0) | ... << 24;         // = T[..] ^ T[..], dword XOR
```

The byte-wise XORs in the decompile are one little-endian dword XOR, so `w = T[P[2r]&7] ^ T[P[2r+1]&7]`

The first half (F(a)) of the round function

```c
v10 = *v6 * ((v9 + v2) ^ ((v9 + v2) >> 15));
v13 = ((rotl(v10, (v9>>27)|1)) >> 12) ^ rotl(v10, (v9>>27)|1) ^ v3;
```

with `x = w + a`, this is:

```
x = x ^ (x >> 15)
x = K * x (mod 2^32)
x = rotl(x, (w >> 27) | 1)
F(a) = x ^ (x >> 12)
a' = F(a) ^ b
```

As for the second half (G(c)) of the round function

```c
v11 = ((v9 ^ 0x5BD1E995) + v4) ^ (((v9 ^ 0x5BD1E995) + v4) >> 15);
v12 = *v6 ^ 0x1000193;
v14 = rotl(v12 * v11, ((v9 ^ 0x5BD1E995) >> 27) | 1);
v15 = (v14 >> 12) ^ v14 ^ v5;
```

it has the key `w2 = w ^ 0x5BD1E995` and multiplier `K ^ 0x1000193` and the structure is pretty much exactly what F's is

It implies `G(c) = F(c) evaluated with (K ^ 0x1000193, w2)` and `c' = G(c) ^ d`. And then state shuffles

```c
v3 = v4;     // b' = c
v5 = v2;     // d' = a
...
v4 = v15;    // c' = G(c) ^ d
v2 = v13;    // a' = F(a) ^ b
```

So after one round, the state changes like this: 

```text
(a, b, c, d)  ->  ( F(a) ^ b,   c,   G(c) ^ d,   a )
```

Then after these rounds there is a final comparision: 

```c
return (v4 ^ 0x7EF60F9 | v2 ^ 0x6B1B4566 | v13 ^ 0x5AB461BB | v15 ^ 0x23A44C4A) == 0;
```

If we write this logic in python it would look something like this

```py
import struct
M = 0xFFFFFFFF
rotl = lambda x, s: ((x << s) | (x >> (32 - s))) & M

K = [0x46C73449,0x42A518FF,0x30356ECF,0xC25ACEA7,0xDA686293,0x8DC65AF7]

P = struct.pack("<3I", 0x6000207, 0x4000305, 0x5000105)

T = [0xFC6BB681,0x5A7D98D,0xB007FF4F,0xAE0EC1B7,
     0xFE42DD8D,0x6076A509,0x66AB6104,0xE5FBB529]

def F(a, k, w):
    x = (w + a) & M
    x ^= x >> 15
    x = (k * x) & M
    x = rotl(x, (w >> 27) | 1)
    return x ^ (x >> 12)

def fwd(a, b, c, d):
    for r in range(6):
        w  = T[P[2*r] & 7] ^ T[P[2*r+1] & 7]
        w2 = w ^ 0x5BD1E995
        a, b, c, d = F(a, K[r], w) ^ b, c, F(c, K[r] ^ 0x1000193, w2) ^ d, a
    return a, b, c, d


TARGETS = (0x5AB461BB, 0x07EF60F9, 0x23A44C4A, 0x6B1B4566)

def checksum(win):
    a_, b_, c_, d_ = struct.unpack("<4I", win)

    if (fwd(a_, b_, c_, d_) == TARGETS):
        return True
    return False
```

Now we can modify this script to invert this logic sequentially from round 6 to round 1 to get the initial input bytes that would have been required to get to the target state

> [invert.py](./invert.py)
```py
import struct
M = 0xFFFFFFFF
rotl = lambda x, s: ((x << s) | (x >> (32 - s))) & M

K = [0x46C73449,0x42A518FF,0x30356ECF,0xC25ACEA7,0xDA686293,0x8DC65AF7]

P = struct.pack("<3I", 0x6000207, 0x4000305, 0x5000105)

T = [0xFC6BB681,0x5A7D98D,0xB007FF4F,0xAE0EC1B7,
     0xFE42DD8D,0x6076A509,0x66AB6104,0xE5FBB529]

def F(a, k, w):
    x = (w + a) & M
    x ^= x >> 15
    x = (k * x) & M
    x = rotl(x, (w >> 27) | 1)
    return x ^ (x >> 12)

# the real checksum rounds
def fwd(a, b, c, d):
    for r in range(6):
        w  = T[P[2*r] & 7] ^ T[P[2*r+1] & 7]
        w2 = w ^ 0x5BD1E995
        a, b, c, d = F(a, K[r], w) ^ b, c, F(c, K[r] ^ 0x1000193, w2) ^ d, a
    return a, b, c, d

a, b, c, d = 0x5AB461BB, 0x07EF60F9, 0x23A44C4A, 0x6B1B4566   # a' b' c' d'
for r in range(5, -1, -1):                                    # undo round 5 .. 0
    w  = T[P[2*r] & 7] ^ T[P[2*r+1] & 7]
    w2 = w ^ 0x5BD1E995
    c0 = b                                  # c = b'
    a0 = d                                  # a = d'
    b0 = a ^ F(a0, K[r], w)                 # b = a' ^ F(a)
    d0 = c ^ F(c0, K[r] ^ 0x1000193, w2)    # d = c' ^ G(c)
    a, b, c, d = a0, b0, c0, d0

if fwd(a, b, c, d) == (0x5AB461BB, 0x07EF60F9, 0x23A44C4A, 0x6B1B4566):
    print(struct.pack("<4I", a, b, c, d).hex())
```

Running this script gives us the required input values we need to enter to get all the graves in the correct positions

```bash
•  python3 invert.py
3cd5e8fbfabe0f57379ee548673363af
```

Now we can't directly use the controller keys to input this combination because of bytes like `0xD5` which can never be formed from this transformation

```c
int __fastcall take_btn_input_for_shifting_graveyard_markers(char a1, char a2)
{
  return (unsigned __int8)(((1 << a1) - 1) & a2) | (unsigned __int8)(2 * a2);
}
```

```
byte = ((r << 1) & 0xFF) | (r & ((1 << i) - 1))      i = button index 0..6
```

and hence, we inject them into the debugger as our current input and give an input to the game for that byte to register, we repeat this process a total of 16 times

Now to do this the most important step is to identify where to inject these values, and we will inject it directly as a return value from the subroutine `take_btn_input_for_shifting_graveyard_markers` (sub_8001630C)

Instead of doing this one by one myself, I decided to write a simple lua script and run it from pcsx-redux's lua console

> [solve.lua](./solve.lua)
```lua
-- one breakpoint hit = one byte (v4)
local SECRET = "3cd5e8fbfabe0f57379ee548673363af"
local RET = 0x80014440

if _G.__inject_bp then
	pcall(function()
		_G.__inject_bp:remove()
	end)
	_G.__inject_bp = nil
end

local bytes = {}
for i = 1, #SECRET, 2 do
	bytes[#bytes + 1] = tonumber(SECRET:sub(i, i + 1), 16)
end
assert(#bytes == 16)

local n = 0
local hits = 0 -- total hits, including ones after we finished

function inject_reset()
	n = 0
	hits = 0
	print("[inject] reset")
end
function inject_status()
	print(string.format("[inject] %d/16 injected, %d total hits", n, hits))
end

-- dump raw words after the return address, to see what the caller does with $v0
function inject_dump(count)
	local mem = PCSX.getMemPtr()
	local base = bit.band(RET, 0x1fffff)
	for i = 0, (count or 16) - 1 do
		local a = base + i * 4
		local w = mem[a] + mem[a + 1] * 0x100 + mem[a + 2] * 0x10000 + mem[a + 3] * 0x1000000
		print(string.format("%08x: %08x", RET + i * 4, w))
	end
end

local function on_return()
	hits = hits + 1
	if n >= 16 then
		return true
	end
	local regs = PCSX.getRegisters()
	n = n + 1
	local old = bit.band(regs.GPR.n.v0, 0xff)
	regs.GPR.n.v0 = bytes[n]
	print(string.format("[inject] hit %3d -> byte %2d/16: $v0 0x%02x -> 0x%02x", hits, n, old, bytes[n]))
	return true
end

_G.__inject_bp = PCSX.addBreakpoint(RET, "Exec", 4, "inject", on_return)
print("[inject] armed. inject_status(), inject_reset(), inject_dump(24)")
```

After running this script and pressing any key on the controller for us to complete 16 insertions (all the bytes injected), we get the flag :)

![flag](./images/flag.gif)

<hr>

**Note:** 
The given README in the handout had an error in the SIO1 Client Setup

Instead Of:
- HOST:PORT (from the challenge description)

It Should Have Been:
- localhost:7777
