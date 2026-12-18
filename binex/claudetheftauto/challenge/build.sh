#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
V8_DIR="${1:-$PWD}"
cd "$V8_DIR"
git apply "$HERE/patch.diff"
gn gen out/chall --args="$(cat "$HERE/args.gn")"
autoninja -C out/chall d8
