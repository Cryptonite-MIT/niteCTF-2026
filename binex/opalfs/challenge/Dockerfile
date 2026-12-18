FROM ubuntu:24.04
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
    qemu-system-x86 busybox-static socat python3 cpio gzip coreutils binutils \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /work
COPY chall/bzImage chall/run.sh /work/chall/
COPY chall/rootfs_overlay /work/chall/rootfs_overlay
COPY src/opalfs.ko /work/src/
COPY packaging/build_initramfs.sh /work/build/
COPY deploy/entrypoint.sh deploy/serve.sh /work/deploy/
RUN chmod +x /work/chall/run.sh /work/deploy/entrypoint.sh /work/deploy/serve.sh \
 && chown -R root:root /work/chall/rootfs_overlay/flag
EXPOSE 1337
ENTRYPOINT ["/work/deploy/entrypoint.sh"]
