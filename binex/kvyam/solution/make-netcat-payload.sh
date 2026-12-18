#!/bin/sh
# Build a single-paste payload for the KVyam L2 netcat console.
#
# The L2 console drops a small amount of the first large input burst after the
# shell starts. The comment prelude below makes that loss harmless, and the
# blank lines after the "cat" command absorb the shell's read-ahead. A heredoc
# delimiter ends the transfer, so no Ctrl-D is needed.
#
# usage: ./make-netcat-payload.sh module.ko > payload.txt
set -e

if [ $# -ne 1 ]; then
	echo "usage: $0 module.ko > payload.txt" >&2
	exit 1
fi

MOD=$1
if [ ! -f "$MOD" ]; then
	echo "no such file: $MOD" >&2
	exit 1
fi

TMP=$(mktemp "${TMPDIR:-/tmp}/kvyam-payload.XXXXXX") || exit 1
trap 'rm -f "$TMP"' EXIT INT TERM

# Debug info is not needed on the target and dominates the module size.
# Fall back to the original file if strip cannot handle the input.
if command -v strip >/dev/null 2>&1 && strip -g -o "$TMP" "$MOD" 2>/dev/null; then
	:
else
	cp "$MOD" "$TMP"
fi

MD5=
if command -v md5sum >/dev/null 2>&1; then
	MD5=$(md5sum "$TMP" | awk '{print $1}')
elif command -v md5 >/dev/null 2>&1; then
	MD5=$(md5 -q "$TMP")
fi
SIZE=$(wc -c < "$TMP" | tr -d ' ')

cat >&2 <<EOF
KVyam netcat payload
  module: $TMP ($SIZE bytes)
  md5:    ${MD5:-unknown}

The payload is written to stdout. Redirect it to a file:

  $0 "$MOD" > payload.txt

Open payload.txt, copy all of it, and paste it into the L2 console.
The heredoc delimiter ends the transfer automatically; no Ctrl-D is needed.
Then run:

  base64 -d /tmp/m.b64 | gunzip > /tmp/m.ko
  busybox md5sum /tmp/m.ko
  insmod /tmp/m.ko
  dmesg | tail

Expected md5: ${MD5:-unknown}
EOF

# Comment lines before the command absorb the first-burst loss. They are
# valid shell comments and survive editors that trim trailing whitespace.
i=0
while [ "$i" -lt 4 ]; do
	printf '#'
	j=0
	while [ "$j" -lt 200 ]; do
		printf 'A'
		j=$((j + 1))
	done
	printf '\n'
	i=$((i + 1))
done

DELIM=KVYAM_B64_EOF
printf "cat > /tmp/m.b64 <<'%s'\n" "$DELIM"

# Blank lines after the command absorb the shell read-ahead. cat writes them
# to the file and base64 ignores them.
i=0
while [ "$i" -lt 512 ]; do
	printf '\n'
	i=$((i + 1))
done

gzip -9 -c "$TMP" | base64 | fold -w 76
printf '%s\n' "$DELIM"
