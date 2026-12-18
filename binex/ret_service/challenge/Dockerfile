FROM debian:bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends qemu-system-arm socat \
    && rm -rf /var/lib/apt/lists/*

RUN useradd -m -u 1000 ctf

WORKDIR /challenge

COPY serve.sh run_qemu.sh zephyr.elf /challenge/
COPY flag.txt /challenge/

RUN chmod 444 /challenge/flag.txt

RUN chmod +x /challenge/serve.sh /challenge/run_qemu.sh \
    && chown -R ctf:ctf /challenge


USER ctf

EXPOSE 1337
ENV PORT=1337

CMD ["/challenge/serve.sh"]
