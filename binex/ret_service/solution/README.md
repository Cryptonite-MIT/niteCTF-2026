## r37_5ervic3

`r37_ervic3` is a two thread Zephyr service on `qemu_cortex_a53`.
- reader  (prio 3) -> UART line -> req.request / req.length / req.ready
- service (prio 5) -> validates first line, prints accepted, re-samples req.length, calls handle_request(n)

- `handle_request(n)` copies `req.request` into a 64-byte stack buffer. `service()` only checks the first line length and password before entering the re sample window.
- The first line must be the 40-byte password `t0+r34ch+hw+h3av3n+y0u+n33d+t0+d13+f1rs7`. `validate_request()` is a known key ARX block chain -> five 8 byte blocks, 8 rounds per block with fixed RK0/RK1, folded into a chained state and compared to `CHK[0..4]`. manually reversible -> undo the chain mixing (ror 16/ror 8, xor previous checkpoint), then reverse the 8 ARX rounds. a wrong password or short line still prints accepted, but never opens the race window -> only `checked == 40 && validate_request()` does.
- To reach the race, send the password, wait for accepted, then send the second line immediately. reader is higher priority, so it preempts service and drains second line during the re sample window. The second line sets `req.length` to 184; service sees `cur != checked`, breaks with n = 184, and calls `handle_request(184)` with the attacker controlled length. That is the race.
- After that we need to create a ROP chain to call semihosting functions(SYS_OPEN, SYS_READ, SYS_WRITE), whose gadgets are provided in the binary to read the flag file from the host machine, rather than the decoy win function. 

### Run solve
[Solve Script](solve.py)
Remote:
`python3 solve.py HOST 1337`
