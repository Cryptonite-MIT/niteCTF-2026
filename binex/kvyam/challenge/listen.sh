#!/bin/bash
set -e

HERE="$(cd "$(dirname "$0")" && pwd)"
PORT="${PORT:-4444}"

if ! command -v socat >/dev/null 2>&1; then
	echo "socat is required for multi-instance listening" >&2
	exit 1
fi

echo "KVyam multi-instance listener on 0.0.0.0:$PORT" >&2

exec socat TCP-LISTEN:"$PORT",reuseaddr,fork \
	EXEC:"$HERE/instance.sh",pty,stderr
