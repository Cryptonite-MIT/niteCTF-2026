#!/bin/sh
echo "127.0.0.1 helpdesk.tessera.test files.tessera.test" >> /etc/hosts
exec supervisord -c /etc/supervisord.conf
