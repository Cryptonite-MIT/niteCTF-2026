#!/bin/bash
set -e

HERE="$(cd "$(dirname "$0")" && pwd)"
KVYAM_ROOT="${KVYAM_ROOT:-$(cd "$HERE/.." && pwd)}"
RELEASE="$KVYAM_ROOT/release"
SHARE_DIR="${SHARE_DIR:-$RELEASE/share}"

# Deliver the flag through a separate read-only 9p device, never on the
# kernel command line (the serial boot log prints the command line).
. "$HERE/flag.sh"

cleanup() {
	rm -rf -- "$FLAG_DIR"
}
trap cleanup EXIT INT TERM

APPEND="console=ttyS0 nokaslr memmap=16M\$0x20000000"
if [ "${KVYAM_FIXED:-0}" = "1" ]; then
	APPEND="$APPEND kvm.kvyam_fixed=1"
fi

qemu-system-x86_64 -enable-kvm -cpu host -m 2048 -smp 2 \
	-kernel "$RELEASE/l1/bzImage" \
	-initrd "$RELEASE/l1/initramfs.cpio.gz" \
	-fsdev "local,security_model=passthrough,id=fsdev0,path=$SHARE_DIR,readonly=on" \
	-device virtio-9p-pci,id=fs0,fsdev=fsdev0,mount_tag=hostshare \
	-fsdev "local,security_model=none,id=fsdev1,path=$FLAG_DIR,readonly=on" \
	-device virtio-9p-pci,id=fs1,fsdev=fsdev1,mount_tag=flagshare \
	-nographic \
	-monitor none \
	-append "$APPEND"
