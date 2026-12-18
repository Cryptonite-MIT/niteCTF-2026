#!/bin/bash
Xvfb :99 -screen 0 1280x1024x24 -nolisten tcp &
sleep 1
export DISPLAY=:99
exec node src/app.js
