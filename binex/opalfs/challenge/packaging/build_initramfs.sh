#!/bin/sh
set -e
OUT=$1; shift
RELEASE=0
if [ "$1" = "--release" ]; then RELEASE=1; shift; fi
R=$(mktemp -d)
mkdir -p $R/bin $R/sbin $R/usr/bin $R/usr/sbin $R/proc $R/sys $R/dev $R/tmp $R/mnt $R/etc
cp /bin/busybox $R/bin/busybox
for a in $(/bin/busybox --list); do [ "$a" = busybox ] && continue; ln -sf /bin/busybox $R/bin/$a 2>/dev/null || true; done
echo "root:x:0:0:root:/root:/bin/sh" > $R/etc/passwd
echo "ctf:x:1000:1000:ctf:/tmp:/bin/sh" >> $R/etc/passwd
echo "root:x:0:" > $R/etc/group; echo "ctf:x:1000:" >> $R/etc/group
cp -a /work/chall/rootfs_overlay/. $R/
if [ "$RELEASE" = 1 ]; then
	sed -i '/^# --- dev only/,/^fi$/d' $R/init
fi
if command -v llvm-strip >/dev/null 2>&1; then
	llvm-strip --strip-debug /work/src/opalfs.ko -o $R/opalfs.ko
elif command -v strip >/dev/null 2>&1; then
	strip --strip-debug /work/src/opalfs.ko -o $R/opalfs.ko
else
	cp /work/src/opalfs.ko $R/opalfs.ko
fi
for f in "$@"; do cp "$f" $R/; done
(cd $R && find . -print0 | cpio --null -o -H newc --owner=0:0 2>/dev/null | gzip -9) > $OUT
rm -rf $R
