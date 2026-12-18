#!/bin/bash
set -euo pipefail

export PORT="${PORT:-4444}"
export KVYAM_ROOT=/opt/kvyam

if [ -z "${FLAG:-}" ]; then
	echo "FLAG must be set" >&2
	exit 1
fi
export FLAG

exec /opt/kvyam/listen.sh
