## Heavenly Tribulation

Technique: **Segmentation Fault Oriented Programming** (fSFOP, from "Crashing Through Defenses:
Exploiting Segfaults and Chaining around Intel CET", IEEE S&P 2026).

### Solve

 **use a SIGSEGV handler.** `callback = __pthread_cleanup_routine`, which does
   `jmp f->routine(f->arg)` with `f = data`. That becomes `sigaction(SIGSEGV, data+0x100, (void *)11)`.
    libc gives us `__restore_rt`
 **Pivot using rbp.** The kernel pushes the addrs onto the SS (https://codebrowser.dev/linux/linux/arch/x86/kernel/shstk.c.html), so the
   `ret` gadget works when it returns to `__restore_rt`.  failed `ret` raises another SIGSEGV
    one frame up the `rbp` chain:
   `__libc_sigaction` frame -> our frame -> overwrite `rbp` .
   At `frame1`, `leave` loads the next frame into `rbp` and `ret` hits `__restore_rt`, so
   `rt_sigreturn` loads the fake sigframe.
4.  each frame orw's the flag

   After the raw syscalls, execution falls into `__libc_sigaction`; its `rets` back into `rbp` = the next frame.

[Solve script](solve.py)
