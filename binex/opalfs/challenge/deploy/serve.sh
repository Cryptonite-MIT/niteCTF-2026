#!/bin/sh
set -e
TIMEOUT=${TIMEOUT:-300}
echo "booting your VM (up to ${TIMEOUT}s)"
cd /work/chall
exec timeout --signal=KILL "$TIMEOUT" ./run.sh
