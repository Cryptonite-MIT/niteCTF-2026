#!/bin/sh

exec socat -T20 TCP-LISTEN:13337,reuseaddr,fork \
  EXEC:"timeout 20 python3 -u /home/ctf/server.py",stderr
