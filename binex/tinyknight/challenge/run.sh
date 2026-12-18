#!/bin/sh
set -eu

set -- qemu-system-x86_64 \
    -cdrom /app/server.iso \
    -m 256M \
    -nographic -monitor none -no-reboot

if [ -r /dev/kvm ] && [ -w /dev/kvm ]; then
    set -- "$@" -enable-kvm -cpu host
else
    set -- "$@" -cpu qemu64,+smap,+smep
fi

exec timeout --foreground --kill-after=5 "${CONN_TIMEOUT:-600}" "$@"
