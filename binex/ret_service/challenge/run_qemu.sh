#!/bin/sh
DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
cd "$DIR"
exec qemu-system-aarch64 \
    -cpu cortex-a53 \
    -machine virt,secure=on,gic-version=3 \
    -nic none \
    -display none \
    -serial stdio \
    -semihosting \
    -kernel "$DIR/zephyr.elf"
