#!/usr/bin/env bash
set -euo pipefail

: "${FLAG:?Set FLAG}"
: "${ADMIN_TOKEN:?Set ADMIN_TOKEN}"

export BOT_URL=http://127.0.0.1:7000
export BOT_HOST=127.0.0.1
export PUBLIC_URL=http://127.0.0.1:9090
export BACKEND_HOST=127.0.0.1
export BACKEND_PORT=9000
export PROXY_PORT=9090

backend_pid= bot_pid= proxy_pid=

cleanup() {
    trap - EXIT TERM INT
    kill "${backend_pid}" "${bot_pid}" "${proxy_pid}" 2>/dev/null || true
    wait "${backend_pid}" "${bot_pid}" "${proxy_pid}" 2>/dev/null || true
}

trap cleanup EXIT
trap 'exit 143' TERM
trap 'exit 130' INT

gunicorn app:app \
    --bind 127.0.0.1:9000 \
    --workers 1 \
    --worker-class gthread \
    --threads 2 \
    --keep-alive 120 \
    --access-logfile - &
backend_pid=$!

python bot.py &
bot_pid=$!

python proxy.py &
proxy_pid=$!

wait -n "${backend_pid}" "${bot_pid}" "${proxy_pid}"
