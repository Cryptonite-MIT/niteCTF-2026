FROM debian:bookworm-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
        ca-certificates \
        coreutils \
        passwd \
        qemu-system-x86 \
        socat \
 && rm -rf /var/lib/apt/lists/*

RUN useradd --create-home --uid 1000 --shell /usr/sbin/nologin ctf

WORKDIR /app
COPY tinyknite.iso /app/server.iso
COPY run.sh entrypoint.sh /app/
RUN chmod 0755 /app/run.sh /app/entrypoint.sh \
 && chown -R ctf:ctf /app

USER ctf
EXPOSE 1337
ENTRYPOINT ["/app/entrypoint.sh"]
