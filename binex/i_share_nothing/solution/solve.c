#define _GNU_SOURCE
#include <sched.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <time.h>

#define PAGE_SIZE 4096
#define SAMPLE_NS 100000ULL
#define SAMPLES_PER_SLOT 10
#define FRAME_BITS 1024
#define FRAME_SAMPLES (FRAME_BITS * SAMPLES_PER_SLOT)
#define RING_BITS 16384
#define RING_MASK (RING_BITS - 1)
#define CAL_N 256
#define GAP_SAMPLES 200

static uint64_t threshold;
static unsigned char hits[RING_BITS];
static uint64_t nsamples;
static uint64_t frame_start;
static int have_frame;
static int in_gap;
static int gap_run;

void clflush(volatile void *p) {
    __asm__ volatile("clflush %0" : : "m"(*(volatile char *)p) : "memory");
}

void mfence(void) {
    __asm__ volatile("mfence" ::: "memory");
}

void lfence(void) {
    __asm__ volatile("lfence" ::: "memory");
}

uint64_t rdtscp(void) {
    uint32_t lo, hi;

    __asm__ volatile("rdtscp" : "=a"(lo), "=d"(hi) :: "rcx","memory");
    return ((uint64_t)hi << 32) | lo;
}

uint64_t reload(volatile unsigned char *p) {
    uint64_t t0, t1;
    unsigned char v;

    t0 = rdtscp();
    v = *p;
    lfence();
    t1 = rdtscp();
    (void)v;
    return t1 - t0;
}

uint64_t now_ns(void) {
    struct timespec ts;

    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (uint64_t)ts.tv_sec * 1000000000ULL + (uint64_t)ts.tv_nsec;
}

void wait_until(uint64_t deadline) {
    while (now_ns() < deadline)
        __asm__ volatile("pause");
}

void pin_cpu(int cpu) {
    cpu_set_t set;

    CPU_ZERO(&set);
    CPU_SET(cpu, &set);
    (void)sched_setaffinity(0, sizeof(set), &set);
}

int cmp_u64(const void *a, const void *b) {
    uint64_t x = *(const uint64_t *)a;
    uint64_t y = *(const uint64_t *)b;

    return (x > y) - (x < y);
}

uint64_t median(uint64_t *v, size_t n) {
    qsort(v, n, sizeof(*v), cmp_u64);
    return v[n / 2];
}

void calibrate(volatile unsigned char *p) {
    uint64_t hit[CAL_N];
    uint64_t miss[CAL_N];

    for (int i = 0; i < CAL_N; i++) {
        hit[i] = reload(p);
    }
    for (int i = 0; i < CAL_N; i++) {
        clflush(p);
        mfence();
        miss[i] = reload(p);
    }
    {
        uint64_t mh = median(hit, CAL_N);
        uint64_t mm = median(miss, CAL_N);

        threshold = (mh + 3 * mm) / 4;
    }
}

int decode_bits(const unsigned char *bits, int off) {
    unsigned char buf[FRAME_BITS / 8];

    for (int i = 0; i < FRAME_BITS / 8; i++) {
        int c = 0;

        for (int j = 0; j < 8; j++) {
            int k = off + i * 8 + j;

            c = (c << 1) | (k < FRAME_BITS ? bits[k] : 0);
        }
        buf[i] = (unsigned char)c;
    }

    for (int i = 0; i + 5 < FRAME_BITS / 8; i++) {
        if (memcmp(buf + i, "nite{", 5) != 0)
            continue;
        for (int j = i + 5; j < FRAME_BITS / 8; j++) {
            if (buf[j] == '}') {
                unsigned char sum = 0;

                if (j + 1 >= FRAME_BITS / 8)
                    return 0;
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
    return 0;
}

int decode_frame(const unsigned char *bits) {
    for (int off = 0; off < 8; off++)
        if (decode_bits(bits, off))
            return 1;
    return 0;
}

void decode(void) {
    unsigned char bits[FRAME_BITS];

    for (int i = 0; i < FRAME_BITS; i++) {
        int h = 0;

        for (int j = 0; j < SAMPLES_PER_SLOT; j++)
            h += hits[(frame_start + (uint64_t)i * SAMPLES_PER_SLOT + j) & RING_MASK];
        bits[i] = (unsigned char)(h < SAMPLES_PER_SLOT / 2);
    }
    if (decode_frame(bits))
        exit(0);
    have_frame = 0;
}

void sample(volatile unsigned char *z) {
    uint64_t deadline = now_ns();

    for (;;) {
        int hit;

        clflush(z);
        mfence();

        deadline += SAMPLE_NS;
        wait_until(deadline);

        hit = reload(z) <= threshold;
        hits[nsamples & RING_MASK] = (unsigned char)hit;

        if (hit) {
            if (in_gap) {
                frame_start = nsamples - SAMPLES_PER_SLOT;
                have_frame = 1;
                in_gap = 0;
            }
            gap_run = 0;
        } else if (!in_gap) {
            gap_run++;
            if (gap_run >= GAP_SAMPLES) {
                in_gap = 1;
                have_frame = 0;
            }
        }

        nsamples++;

        if (have_frame && nsamples - frame_start >= FRAME_SAMPLES)
            decode();
    }
}

int main(void)
{
    volatile unsigned char *cal;
    volatile unsigned char *z;

    pin_cpu(1);

    cal = mmap(NULL, PAGE_SIZE, PROT_READ | PROT_WRITE,
               MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
    cal[0] = 1;

    z = mmap(NULL, PAGE_SIZE, PROT_READ, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
    (void)z[0];

    calibrate(cal);
    sample(z);
    return 0;
}
