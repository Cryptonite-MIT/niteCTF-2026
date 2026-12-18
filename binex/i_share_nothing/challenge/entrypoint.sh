#!/bin/sh
set -eu

: "${FLAG:?FLAG must be set to the production flag}"
: "${PORT:=1338}"
: "${MAX_CHILDREN:=1}"
: "${CONN_TIMEOUT:=900}"

if [ ! -c /dev/kvm ]; then
    echo "[zepade] /dev/kvm is required; pass --device /dev/kvm" >&2
    exit 1
fi

if [ ! -r /dev/kvm ] || [ ! -w /dev/kvm ]; then
    echo "[zepade] /dev/kvm is not accessible to uid $(id -u)" >&2
    echo "[zepade] add --group-add \$(getent group kvm | cut -d: -f3)" >&2
    exit 1
fi

ROOTFS_BUILD=/app/rootfs-build
echo "[zepade] building initramfs from FLAG" >&2
FLAG="$FLAG" BUSYBOX="$ROOTFS_BUILD/tools/busybox" \
    bash "$ROOTFS_BUILD/scripts/mkrootfs.sh"
cp "$ROOTFS_BUILD/build/init.cpio" /app/init.cpio
chmod 0644 /app/init.cpio

echo "[zepade] listening on :$PORT (max-children=$MAX_CHILDREN, timeout=${CONN_TIMEOUT}s, pin=${PIN_CPUS:-none})" >&2

exec socat TCP-LISTEN:"$PORT",reuseaddr,fork,max-children="$MAX_CHILDREN" \
    EXEC:/app/boot.sh,pty,raw,echo=0,stderr,setsid,sigint
