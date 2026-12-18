## claudetheftauto

`PlayerState` is custom d8 object with 3 internal fields.

```text
F0 -> v8::External -> EPT handle -> native payload P
F1 -> size
F2 -> HeapNumber mirror of P as double bits
```

- `patchSlot32`/`readSlot32` validate against `array.length() * 8 + 0x40`, where `0x40` is the snapshot header, not JSArray capacity. `patchSlot32(a, 0x34, 1)` overwrites adjacent `b.FixedDoubleArray.length` with `Smi(0x8000)`. Setting `b.length = 0x8000` gives a 64kb in cage oob window.

- `readSlot32(b, 0, 0x4000)` dumps that window. `donor.adoptLoadout(donor)` leaks donor payload pointer `P`; scanning the dump finds donor F2 mirror at offset 0. `patchSlot32(b, O, 2)` overwrite F2, then `adoptLoadout` exchanges F2 into the ept slot without checking ept consistency. this is the sandbox escape → arbitrary native R/W.

- native r/w locates `d8`, then libc through `mprotect` GOT and elf parsing. the real `ArrayBuffer::Allocator` object is overwritten with a fake c++ vtable (`ucontext_t`; `new ArrayBuffer()`) dispatches to `setcontext`, which calls `execve("/readflag", 0, 0)` and prints the flag.

### Run solve

[Solve script](solve.js)

Remote:

```bash
python3 send_remote.py HOST PORT solve.js
```

