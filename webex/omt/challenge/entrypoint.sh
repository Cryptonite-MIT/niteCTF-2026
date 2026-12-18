#!/bin/bash
set -e
echo "127.0.0.1 palimpsest.test render.palimpsest.test" >> /etc/hosts
exec /usr/bin/supervisord -n -c /etc/supervisord.conf
