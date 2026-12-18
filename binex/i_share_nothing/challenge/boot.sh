#!/bin/sh
set -eu

set -- qemu-system-x86_64 \
    -enable-kvm -cpu host \
    -kernel /app/bzImage \
    -initrd /app/init.cpio \
    -append 'console=ttyS0 init=/init panic=1 loglevel=3' \
    -nographic -monitor none -no-reboot -net none \
    -smp 2 -m 256M

if [ -n "${PIN_CPUS:-}" ] && command -v taskset >/dev/null 2>&1; then
    set -- taskset -c "$PIN_CPUS" "$@"
fi

exec timeout --foreground --kill-after=5 "${CONN_TIMEOUT:-900}" "$@"
