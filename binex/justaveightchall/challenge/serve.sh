#!/bin/sh
set -eu
ulimit -c 0
export V8CHAL=1
exec /usr/bin/timeout -k 1s 30s /usr/local/bin/d8 /opt/justav8chall/service.js
