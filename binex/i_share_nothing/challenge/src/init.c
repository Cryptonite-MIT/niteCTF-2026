#define _GNU_SOURCE
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <sys/mount.h>
#include <sys/stat.h>
#include <sys/wait.h>
#include <unistd.h>
#include <termios.h>

static void wr(const char *path, const char *value)
{
    int fd = open(path, O_WRONLY);

    if (fd < 0)
        return;
    (void)write(fd, value, strlen(value));
    close(fd);
}

static void mkdir_if(const char *path, mode_t mode)
{
    (void)mkdir(path, mode);
}

static void tty_cleanup(int fd)
{
    struct termios tio;

    if (tcgetattr(fd, &tio) == 0) {
        tio.c_lflag &= ~(ECHO | ECHONL);
        (void)tcsetattr(fd, TCSANOW, &tio);
        (void)tcflush(fd, TCIFLUSH);
    }
}

int main(void)
{
    char *victim_argv[] = { "helper", NULL };
    char *shell_argv[] = { "sh", NULL };
    pid_t victim;
    pid_t shell;
    int fd;
    int status;

    mkdir_if("/proc", 0555);
    mkdir_if("/sys", 0555);
    mkdir_if("/dev", 0755);
    mkdir_if("/tmp", 1777);
    mkdir_if("/home", 0755);
    mkdir_if("/home/player", 0755);

    (void)mount("proc", "/proc", "proc", 0, "hidepid=2");
    (void)mount("sysfs", "/sys", "sysfs", MS_RDONLY, NULL);
    (void)mount("devtmpfs", "/dev", "devtmpfs", 0, NULL);

    wr("/proc/sys/kernel/yama/ptrace_scope", "3\n");
    wr("/proc/sys/kernel/kptr_restrict", "2\n");
    wr("/proc/sys/kernel/dmesg_restrict", "1\n");
    wr("/proc/sys/kernel/perf_event_paranoid", "4\n");
    wr("/proc/sys/kernel/unprivileged_bpf_disabled", "1\n");

    victim = fork();
    if (victim == 0) {
        execv("/bin/helper", victim_argv);
        _exit(127);
    }

    wr("/proc/sys/kernel/modules_disabled", "1\n");

    (void)setgid(1000);
    (void)setuid(1000);

    fd = open("/dev/ttyS0", O_RDWR);
    if (fd < 0)
        fd = open("/dev/console", O_RDWR);
    if (fd >= 0) {
        tty_cleanup(fd);
        dup2(fd, 0);
        dup2(fd, 1);
        dup2(fd, 2);
        if (fd > 2)
            close(fd);
    }

    shell = fork();
    if (shell == 0) {
        (void)setsid();
        (void)ioctl(0, TIOCSCTTY, 0);
        tty_cleanup(0);
        execv("/bin/sh", shell_argv);
        perror("init: exec sh");
        _exit(127);
    }
    if (shell > 0) {
        while (waitpid(shell, &status, 0) < 0)
            ;
    }
    for (;;)
        pause();
}
