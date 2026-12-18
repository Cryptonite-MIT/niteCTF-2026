#!/bin/sh

set -eu
umask 077

random_hex() {
    node -e "process.stdout.write(require('crypto').randomBytes($1).toString('hex'))"
}


: "${JWT_SECRET:=$(random_hex 32)}"
: "${ADMIN_USERNAME:=admin-$(random_hex 8)}"
: "${ADMIN_PASSWORD:=$(random_hex 24)}"
export JWT_SECRET ADMIN_USERNAME ADMIN_PASSWORD

: "${PORT:=3000}"
: "${BOT_REQUEST_TIMEOUT_MS:=75000}"
: "${PUBLIC_ORIGIN:?Set PUBLIC_ORIGIN to the exact player-facing origin}"
: "${BOT_URL:?Set BOT_URL to the bot service's reachable URL (its own image/container)}"
: "${ADMIN_BOX_SECRET:=ZmxhZ3tTRVRfRkxBR19CRUZPUkVfSE9TVElOR30=}"
export PORT BOT_REQUEST_TIMEOUT_MS PUBLIC_ORIGIN BOT_URL ADMIN_BOX_SECRET

printf '%s\n' '[startup] admin credentials in effect for this container:'
printf 'ADMIN_USERNAME=%s\n' "$ADMIN_USERNAME"
printf 'ADMIN_PASSWORD=%s\n' "$ADMIN_PASSWORD"
printf '%s\n' '[startup] make sure the bot container has these EXACT SAME two values.'
printf '%s\n' '[startup] JWT signing secret in effect (not printed).'
printf '[startup] public origin: %s\n' "$PUBLIC_ORIGIN"
printf '[startup] bot url: %s\n' "$BOT_URL"

exec "$@"
