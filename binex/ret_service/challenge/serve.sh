#!/bin/sh
DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
PORT=${PORT:-1337}
exec socat TCP-LISTEN:"$PORT",reuseaddr,fork EXEC:"$DIR/run_qemu.sh",pty,stderr,raw,echo=0
