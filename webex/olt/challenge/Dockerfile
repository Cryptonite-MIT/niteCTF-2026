FROM node:20-alpine

RUN apk add --no-cache nginx redis chromium font-noto supervisor

# --- app ---
WORKDIR /app
COPY app/package.json .
RUN npm install --omit=dev --no-audit --no-fund
COPY app/server.js app/views.js ./
COPY app/public ./public

# --- bot ---
WORKDIR /bot
COPY bot/package.json .
RUN npm install --omit=dev --no-audit --no-fund
COPY bot/bot.js .
RUN sed -i 's/).listen(3000)/).listen(3001)/' bot.js

# --- nginx ---
RUN rm -f /etc/nginx/http.d/default.conf
COPY nginx/tessera.conf /etc/nginx/http.d/tessera.conf
RUN sed -i 's|http://app:3000|http://127.0.0.1:3000|' /etc/nginx/http.d/tessera.conf

# --- shared state ---
RUN mkdir -p /srv/files /var/log/supervisor

COPY supervisord.conf /etc/supervisord.conf
COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

ENV NODE_ENV=production \
    REDIS_URL=redis://127.0.0.1:6379 \
    BOT_URL=http://127.0.0.1:3001 \
    PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium-browser

EXPOSE 8080 8081

ENTRYPOINT ["/entrypoint.sh"]
