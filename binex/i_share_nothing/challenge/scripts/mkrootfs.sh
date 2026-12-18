#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BUSYBOX="${BUSYBOX:-$ROOT/tools/busybox}"
STAGE="$ROOT/build/rootfs"
OUT="$ROOT/build/init.cpio"

: "${FLAG:?FLAG must be set to the production flag}"

[ -x "$BUSYBOX" ] || { echo "missing busybox: $BUSYBOX" >&2; exit 1; }
[ -f "$ROOT/build/init" ] || { echo "missing build/init" >&2; exit 1; }
[ -f "$ROOT/build/victim" ] || { echo "missing build/victim" >&2; exit 1; }

rm -rf "$STAGE"
mkdir -p "$STAGE"/{bin,dev,proc,sys,tmp,home/player,etc}
chmod 1777 "$STAGE/tmp"

cp "$BUSYBOX" "$STAGE/bin/busybox"
for a in sh cat ls id ps echo mkdir chmod chown mount umount sleep dd \
         hexdump od wc head tail grep cp mv rm ln touch printf test kill \
         cpio uname sync; do
    ln -s busybox "$STAGE/bin/$a"
done

cp "$ROOT/build/init" "$STAGE/init"
cp "$ROOT/build/victim" "$STAGE/bin/helper"
chmod 0755 "$STAGE/init"
chmod 0700 "$STAGE/bin/helper"

printf '%s\n' "$FLAG" > "$STAGE/flag"
chmod 0400 "$STAGE/flag"

cat > "$STAGE/etc/passwd" <<'EOF'
root:x:0:0:root:/root:/bin/sh
player:x:1000:1000:player:/home/player:/bin/sh
EOF
cat > "$STAGE/etc/group" <<'EOF'
root:x:0:
player:x:1000:
EOF

(cd "$STAGE" && find . -print0 | cpio --null -H newc -o -R 0:0 > "$OUT")
echo "[rootfs] production $OUT"
