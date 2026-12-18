FROM node:26-bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends tini \
    && rm -rf /var/lib/apt/lists/* \
    && adduser --disabled-password --gecos '' appuser

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY server.js docker-entrypoint.sh ./
COPY frontend ./frontend
RUN chmod +x docker-entrypoint.sh \
    && chown -R appuser:appuser /app

ENV NODE_ENV=production
EXPOSE 3000

USER appuser

HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=5 \
    CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["tini", "-g", "--", "./docker-entrypoint.sh"]
CMD ["node", "server.js"]
#test again
