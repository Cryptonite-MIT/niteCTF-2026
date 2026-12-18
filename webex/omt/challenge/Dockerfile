FROM node:20-bookworm-slim

ARG CHROME_VERSION=160.0.8166.0

RUN apt-get update && apt-get install -y --no-install-recommends \
      supervisor redis-server \
      ca-certificates curl unzip fonts-liberation \
      libasound2 libatk-bridge2.0-0 libatk1.0-0 libatspi2.0-0 libcairo2 libcups2 libdbus-1-3 libdrm2 \
      libexpat1 libgbm1 libglib2.0-0 libnspr4 libnss3 libpango-1.0-0 libudev1 libvulkan1 \
      libx11-6 libxcb1 libxcomposite1 libxdamage1 libxext6 libxfixes3 libxkbcommon0 libxrandr2 \
    && rm -rf /var/lib/apt/lists/*

RUN curl -fsSL -o /tmp/chrome.zip \
      "https://storage.googleapis.com/chrome-for-testing-public/${CHROME_VERSION}/linux64/chrome-linux64.zip" \
    && unzip -q /tmp/chrome.zip -d /opt && mv /opt/chrome-linux64 /opt/chrome && rm /tmp/chrome.zip \
    && /opt/chrome/chrome --version

WORKDIR /app
COPY app/package.json app/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY app/ .

WORKDIR /bot
COPY bot/package.json bot/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY bot/bot.js .

COPY supervisord.conf /etc/supervisord.conf
COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

ENV REDIS_URL=redis://127.0.0.1:6379

EXPOSE 3000

ENTRYPOINT ["/entrypoint.sh"]
