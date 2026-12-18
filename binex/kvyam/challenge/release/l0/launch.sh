#!/bin/bash
set -e

HERE="$(cd "$(dirname "$0")/.." && pwd)"
SHARE_DIR="${SHARE_DIR:-$HERE/share}"
SERIAL="${KVYAM_SERIAL:-stdio}"
SERIAL_PORT="${KVYAM_SERIAL_PORT:-4444}"

mkdir -p "$SHARE_DIR"

# The flag is delivered through a separate read-only 9p device that only L1
# mounts. Never put it on the kernel command line: the L1 serial boot log
# prints the command line to the console.
FLAG_DIR="${KVYAM_FLAG_DIR:-}"
if [ -n "$FLAG_DIR" ] && [ -f "$FLAG_DIR/flag" ]; then
	# Pre-provisioned by the container entrypoint.
	CLEAN_FLAG_DIR=0
else
	if [ -z "${FLAG:-}" ]; then
		echo "FLAG must be set (or provide KVYAM_FLAG_DIR with a flag file)" >&2
		exit 1
	fi
	FLAG_VALUE="$FLAG"
	unset FLAG
	if [ -z "$FLAG_DIR" ]; then
		FLAG_DIR="$(mktemp -d "${TMPDIR:-/tmp}/kvyam-flag.XXXXXX")"
		CLEAN_FLAG_DIR=1
	else
		mkdir -p "$FLAG_DIR"
		CLEAN_FLAG_DIR=0
	fi
	chmod 700 "$FLAG_DIR"
	printf '%s\n' "$FLAG_VALUE" > "$FLAG_DIR/flag"
	chmod 600 "$FLAG_DIR/flag"
	unset FLAG_VALUE
fi

cleanup() {
	if [ "${CLEAN_FLAG_DIR:-0}" = "1" ]; then
		rm -rf -- "$FLAG_DIR"
	else
		rm -f -- "$FLAG_DIR/flag"
	fi
}
trap cleanup EXIT INT TERM

APPEND="console=ttyS0 nokaslr memmap=16M\$0x20000000"
if [ "${KVYAM_FIXED:-0}" = "1" ]; then
	APPEND="$APPEND kvm.kvyam_fixed=1"
fi

COMMON=(
	qemu-system-x86_64 -enable-kvm -cpu host -m 2048 -smp 2
	-kernel "$HERE/l1/bzImage"
	-initrd "$HERE/l1/initramfs.cpio.gz"
	-fsdev "local,security_model=passthrough,id=fsdev0,path=$SHARE_DIR,readonly=on"
	-device virtio-9p-pci,id=fs0,fsdev=fsdev0,mount_tag=hostshare
	-fsdev "local,security_model=none,id=fsdev1,path=$FLAG_DIR,readonly=on"
	-device virtio-9p-pci,id=fs1,fsdev=fsdev1,mount_tag=flagshare
	-monitor none
	-append "$APPEND"
)

if [ "$SERIAL" = "tcp" ]; then
	"${COMMON[@]}" -display none \
		-serial "tcp:127.0.0.1:$SERIAL_PORT,server=on,wait=off"
else
	"${COMMON[@]}" -nographic
fi
