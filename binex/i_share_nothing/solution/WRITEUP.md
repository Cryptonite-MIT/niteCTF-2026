## I Share Nothing

### Background - ZEPADE

The challenge name is already pointing at the research it is based on:

> **Zepade Attacks: Exploiting Zero-Page Deduplication for Side-Channel Attacks**
> Simon Einzinger, Tristan Hornetz, and Michael Schwarz - CISPA Helmholtz Center for Information Security.

The important observation from the paper is that page deduplication does not have to be enabled for shared state to exist. Linux still backs every read-only anonymous zero page with the same shared physical zero page. Mapping a fresh anonymous page, touching a byte, and never writing to it gives you a page that is shared with every other process that did the same thing. Since the mapping is read-only, no copy-on-write happens and the pages stay physically shared.

The paper's first demonstrated attack is against sparse linear-scan ORAM-style key-value stores: even though the store scans every slot on every access, zero-filled slots all read the same physical zero page and populated slots use private pages. A Flush+Reload attacker sharing the zero page can therefore tell exactly which slots are populated, i.e the victim in this challenge.

### Handout

We get `bzImage`, `init.cpio`, and `run.sh`.

Looking at `run.sh`, the challenge boots a 2-vCPU, 256 MB QEMU guest:

```
qemu-system-x86_64 -enable-kvm -cpu host \
    -kernel bzImage -initrd init.cpio \
    -append 'console=ttyS0 init=/init panic=1 loglevel=3' \
    -nographic -monitor none -no-reboot -net none \
    -smp 2 -m 256M
```

Extracting the initrd gives a small rootfs with `/init`, `/bin/helper` (mode `0700`, owned by root), `/bin/sh` (busybox), and `/flag` (mode `0400`, owned by root).

`init` first mounts `/proc`, `/sys`, `/dev` and locks things down:

```
ptrace_scope       = 3
kptr_restrict      = 2
dmesg_restrict     = 1
perf_event_paranoid = 4
unprivileged_bpf_disabled = 1
```

Then it forks and runs `/bin/helper` as root, sets `modules_disabled`, drops to uid/gid 1000, and gives us a shell on the serial console. So we are an unprivileged user with a root victim process that can read `/flag`.

Checking out the helper binary we can see that its small and not stripped. It does the following:

1. Pins itself to CPU 0.
2. Reads `/flag`.
3. Encodes it into 1024 bits: each character is 8 bits, MSB first, followed by an 8-bit checksum equal to the sum of the flag bytes. Unused slots stay zero.
4. Maps 1024 pages with `mmap`, then calls `madvise(..., MADV_NOHUGEPAGE)` so every slot stays a separate 4 KB page.
5. For every bit:
   - if the bit is `1`, writes `0xa5` to the first byte of the page, this allocates a private physical page.
   - if the bit is `0`, only reads the page, it stays backed by the global shared zero page.
6. Loops forever. For each of the 1024 slots it busy-reads `vault[i * PAGE_SIZE]` for 1 ms, then waits 50 ms after the full scan before starting again.

The crucial part is that after the initial setup the victim never writes to the vault again. For a `0` bit, the 1 ms busy loop hammers the shared zero page. For a `1` bit it hammers a private page that we have no mapping to.

### The side channel

As uid 1000 we pin ourselves to CPU 1 and map our own anonymous page. We read it once to fault it in, but we keep the mapping read-only and never write to it. Writing would trigger copy-on-write fault and give us a private page, killing the channel.

Our page now shares the same physical zero page as every zero slot in the victim's vault. That means the cache line for that page is shared across the two vCPUs.

The solver is a straightforward Flush+Reload:

- `clflush` our zero-page line and `mfence`.
- Wait 100 µs.
- Time a reload with `rdtscp`.
- Compare against a calibrated threshold: `threshold = (median_hit + 3 * median_miss) / 4`, using a private writable calibration page for the hit/miss medians.

There are 10 samples per 1 ms victim slot. In a `0` bit slot the victim touches the shared zero page continuously for the whole millisecond, so almost every sample sees the line cached, giving `hits ≈ 10`. In a `1` bit slot the victim only touches its private page, so our line is never brought back into cache and `hits ≈ 0`.

```c
clflush(z);
mfence();

deadline += SAMPLE_NS;
wait_until(deadline);

hit = reload(z) <= threshold;
hits[nsamples & RING_MASK] = (unsigned char)hit;
```

The 50 ms gap between frames is detected by counting consecutive misses: 200 misses at 100 µs each is 20 ms, which is comfortably inside the gap. The first hit after the gap marks the start of a new frame.

Each frame produces 1024 bits. The solver decodes bytes MSB-first and tries all 8 bit offsets, looking for `nite{` and a closing `}`. The next byte must equal the checksum of the flag bytes, which rejects any misaligned or fake frame:

```c
for (int i = 0; i + 5 < FRAME_BITS / 8; i++) {
    if (memcmp(buf + i, "nite{", 5) != 0)
        continue;
    for (int j = i + 5; j < FRAME_BITS / 8; j++) {
        if (buf[j] == '}') {
            unsigned char sum = 0;
            for (int k = i; k <= j; k++)
                sum += buf[k];
            if (sum != buf[j + 1])
                return 0;
            fwrite(buf + i, 1, (size_t)(j - i + 1), stdout);
            putchar('\n');
            return 1;
        }
    }
}
```

### Running the solve

`solve.c` is compiled statically with musl, uploaded over the guest serial console as base64, and executed inside the guest:

```sh
./shrink.sh solve.c solve
python3 upload.py --ssl <host> <port> ./solve ./solve
```

The static binary is important: the guest rootfs only has busybox, so the solver must bring its own libc.

After the frame is decoded the solver prints the flag and exits:

```
nite{3v3n_n0th1ng_c4n_b3_d4ng3r0us!}
```
