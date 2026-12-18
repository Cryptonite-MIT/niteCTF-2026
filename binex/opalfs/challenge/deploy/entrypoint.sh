#!/bin/sh
set -e

if [ -z "$FLAG" ]; then
    echo "FATAL: \$FLAG is not set - the instancer must inject it (challenge.yaml -> secret)." >&2
    exit 1
fi
printf '%s\n' "$FLAG" > /work/chall/rootfs_overlay/flag
chmod 0644 /work/chall/rootfs_overlay/flag

/work/build/build_initramfs.sh /work/chall/initramfs.cpio.gz --release

if [ ! -w /dev/kvm ]; then
    echo "WARNING: /dev/kvm not available - run.sh will fall back to TCG and the" >&2
    echo "         10ms race window will be much harder than intended." >&2
fi

PORT=${PORT:-1337}
MAX_CONN=${MAX_CONN:-16}
echo "opalfs host listening on :$PORT (timeout=${TIMEOUT:-300}s max_conn=$MAX_CONN)" >&2

exec socat TCP-LISTEN:"$PORT",reuseaddr,fork,max-children="$MAX_CONN" \
    EXEC:"/work/deploy/serve.sh",pty,stderr,setsid,sigint,sane
