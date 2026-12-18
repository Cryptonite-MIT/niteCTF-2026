#define _GNU_SOURCE
#include <fcntl.h>
#include <sched.h>
#include <stdint.h>
#include <string.h>
#include <sys/mman.h>
#include <time.h>
#include <unistd.h>

#define PAGE_SIZE 4096
#define N_SLOTS 1024
#define SLOT_NS 1000000ULL
#define GAP_NS 50000000ULL
#define MAX_FLAG 126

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
    sched_setaffinity(0, sizeof(set), &set);
}

int read_flag(const char *path, char *flag, size_t size) {
    int fd = open(path, O_RDONLY);
    ssize_t n;

    if (fd < 0)
        return -1;
    n = read(fd, flag, size - 1);
    close(fd);
    if (n <= 0)
        return -1;

    while (n > 0 && (flag[n - 1] == '\n' || flag[n - 1] == '\r'))
        n--;
    flag[n] = '\0';

    return (int)n;
}

void make_bits(const char *flag, int len, unsigned char *bits) {
    unsigned char sum = 0;

    memset(bits, 0, N_SLOTS);
    for (int i = 0; i < len; i++) {
        unsigned char c = (unsigned char)flag[i];

        sum += c;
        for (int j = 0; j < 8; j++)
            bits[i * 8 + j] = (c >> (7 - j)) & 1;
    }
    for (int j = 0; j < 8; j++)
        bits[len * 8 + j] = (sum >> (7 - j)) & 1;
}

int main(int argc, char **argv) {
    const char *path = argc > 1 ? argv[1] : "/flag";
    unsigned char bits[N_SLOTS];
    volatile unsigned char *vault;
    char flag[MAX_FLAG + 1];
    uint64_t deadline;
    int len;
    size_t i;

    pin_cpu(0);

    len = read_flag(path, flag, sizeof(flag));
    if (len <= 0)
        return 1;
    make_bits(flag, len, bits);

    vault = mmap(NULL, (size_t)N_SLOTS * PAGE_SIZE,
                 PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);

    madvise((void *)vault, (size_t)N_SLOTS * PAGE_SIZE, MADV_NOHUGEPAGE);

    for (i = 0; i < N_SLOTS; i++) {
        if (bits[i])
            vault[i * PAGE_SIZE] = 0xa5;
        else
            (void)vault[i * PAGE_SIZE];
    }
    deadline = now_ns();
    for (;;) {
        for (i = 0; i < N_SLOTS; i++) {
            deadline += SLOT_NS;
            while (now_ns() < deadline)
                vault[i * PAGE_SIZE];
        }
        deadline += GAP_NS;
        wait_until(deadline);
    }
}
