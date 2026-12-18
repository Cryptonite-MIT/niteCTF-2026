# Resolve FLAG into a private directory for one QEMU instance.
#
# Sets FLAG_DIR. The caller owns the cleanup trap.

if [ -z "${FLAG:-}" ]; then
	echo "FLAG must be set" >&2
	exit 1
fi

FLAG_DIR="$(mktemp -d "${TMPDIR:-/tmp}/kvyam-flag.XXXXXX")"
chmod 700 "$FLAG_DIR"
printf '%s\n' "$FLAG" > "$FLAG_DIR/flag"
chmod 600 "$FLAG_DIR/flag"
unset FLAG
