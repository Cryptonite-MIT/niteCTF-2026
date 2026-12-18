#!/bin/sh
set -eu
exec /usr/bin/timeout -k 1s 40s /usr/bin/python3 -u /opt/chall/server.py
