FROM node:26-bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends tini \
    && rm -rf /var/lib/apt/lists/* \
    && adduser --disabled-password --gecos '' appuser

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev \
    && npx playwright install-deps chromium


RUN chown -R appuser:appuser /app /home/appuser
ENV HOME=/home/appuser
USER appuser
RUN npx playwright install chromium
USER root

COPY bot.js index.js ./
RUN chown -R appuser:appuser /app

ENV NODE_ENV=production


USER appuser

HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=5 \
    CMD node -e "fetch('http://127.0.0.1:'+(process.env.BOT_PORT||4000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"


ENTRYPOINT ["tini", "-g", "--", "node", "index.js"]
#test again
