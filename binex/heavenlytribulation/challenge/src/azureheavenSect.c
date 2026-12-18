#define _GNU_SOURCE
#include <linux/audit.h>
#include <linux/filter.h>
#include <linux/seccomp.h>
#include <stddef.h>
#include <stdint.h>
#include <signal.h>
#include <stdio.h>
#include <string.h>
#include <sys/prctl.h>
#include <sys/syscall.h>
#include <unistd.h>


struct request;

struct request {
    unsigned char data[0x10000];
    int (*volatile callback)(struct request *, const void *);
};

static int idle_callback(struct request *request, const void *event) {
    (void)request;
    (void)event;
    return 0;
}

static void read_exact(void *destination, size_t count) {
    unsigned char *cursor = destination;
    while (count != 0) {
        ssize_t n = read(STDIN_FILENO, cursor, count);
        if (n <= 0) _exit(10);
        cursor += n;
        count -= (size_t)n;
    }
}


static uintptr_t gate_ip(void) {
    return (uintptr_t)getppid + 0xb;
}

#define IP_LO offsetof(struct seccomp_data, instruction_pointer)
#define IP_HI (offsetof(struct seccomp_data, instruction_pointer) + 4)

static void install_filter(void) {
    uintptr_t ip = gate_ip();
    struct sock_filter instructions[] = {
        /* 0 */ BPF_STMT(BPF_LD | BPF_W | BPF_ABS, offsetof(struct seccomp_data, arch)),
        /* 1 */ BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, AUDIT_ARCH_X86_64, 1, 0),
        /* 2 */ BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_KILL_PROCESS),
        /* 3 */ BPF_STMT(BPF_LD | BPF_W | BPF_ABS, offsetof(struct seccomp_data, nr)),
        /* 4 */ BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, __NR_read, 12, 0),
        /* 5 */ BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, __NR_rt_sigaction, 11, 0),
        /* 6 */ BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, __NR_rt_sigreturn, 10, 0),
        /* 7 */ BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, __NR_exit, 9, 0),
        /* 8 */ BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, __NR_exit_group, 8, 0),
        /* 9 */ BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, __NR_openat, 2, 0),
        /* 10 */ BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, __NR_write, 1, 0),
        /* 11 */ BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_KILL_PROCESS),
        /* 12 */ BPF_STMT(BPF_LD | BPF_W | BPF_ABS, IP_LO),
        /* 13 */ BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, (uint32_t)ip, 0, 2),
        /* 14 */ BPF_STMT(BPF_LD | BPF_W | BPF_ABS, IP_HI),
        /* 15 */ BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, (uint32_t)(ip >> 32), 1, 0),
        /* 16 */ BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_KILL_PROCESS),
        /* 17 */ BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_ALLOW),
    };
    struct sock_fprog program = {
        .len = (unsigned short)(sizeof(instructions) / sizeof(instructions[0])),
        .filter = instructions,
    };
    if (prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0) != 0) _exit(20);
    if (prctl(PR_SET_SECCOMP, SECCOMP_MODE_FILTER, &program) != 0) _exit(21);
}

__attribute__((noinline)) static void service(void) {
    struct request request;
    memset(&request, 0, sizeof(request));
    request.callback = idle_callback;
    printf("The azure heaven sect welcomes you junior qi gathering dao brothers, even with a five element spiritual root you can become an immortal and ascend into the heavens \n");
    printf("the path of dao cultivation is replete with myriad tribulations but you must persevere to attain the true nirvana, for that reason I will impart to you two dao treasures that will help you defy the heavens and cultivate immortality, Good Luck Junior! \n ");
    printf("%p %p\n", request.data, read);
    fflush(stdout);

    install_filter();
    read_exact(request.data, 0x10018);
    request.callback(&request, request.data + 0x100);
}



int main(void) {
    setvbuf(stdout, NULL, _IONBF, 0);
    for (int descriptor = 3; descriptor < 1024; ++descriptor) close(descriptor);
    service();
    return 0;
}
