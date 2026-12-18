#!/bin/sh
set -eu

: "${PORT:=1337}"
: "${MAX_CHILDREN:=64}"
: "${CONN_TIMEOUT:=600}"

echo "[tinyknight] listening on :$PORT (max-children=$MAX_CHILDREN, timeout=${CONN_TIMEOUT}s)" >&2

exec socat TCP-LISTEN:"$PORT",reuseaddr,fork,max-children="$MAX_CHILDREN" \
    EXEC:/app/run.sh,pty,raw,echo=0,stderr,setsid,sigint
