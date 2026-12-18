# syntax=docker/dockerfile:1
FROM debian:bookworm-slim AS builder

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
        ca-certificates \
        musl-tools \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /src
COPY src/init.c src/victim.c ./
COPY scripts/mkrootfs.sh ./scripts/
COPY tools/busybox ./tools/busybox

RUN mkdir -p build \
 && musl-gcc -Os -static -flto -s -std=gnu11 init.c -o build/init \
 && musl-gcc -Os -static -flto -s -std=gnu11 victim.c -o build/victim \
 && chmod 0755 tools/busybox

FROM debian:bookworm-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
        bash \
        ca-certificates \
        coreutils \
        cpio \
        findutils \
        passwd \
        qemu-system-x86 \
        socat \
        util-linux \
 && rm -rf /var/lib/apt/lists/*

RUN useradd --create-home --uid 1000 --shell /usr/sbin/nologin ctf \
 && groupadd -f --system kvm \
 && usermod -aG kvm ctf

WORKDIR /app
COPY --from=builder /src /app/rootfs-build
COPY artifacts/bzImage /app/bzImage
COPY boot.sh entrypoint.sh /app/
RUN chmod 0755 \
        /app/boot.sh \
        /app/entrypoint.sh \
        /app/rootfs-build/scripts/mkrootfs.sh \
        /app/rootfs-build/tools/busybox \
        /app/rootfs-build/build/init \
        /app/rootfs-build/build/victim \
 && chown -R ctf:ctf /app

USER ctf
EXPOSE 1338
ENTRYPOINT ["/app/entrypoint.sh"]
