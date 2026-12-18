FROM debian:bookworm-slim@sha256:e67eeead736ff7bbe258ef088bff683635c561b1fcfefad0806c1df4ab49ce0e AS build

ARG FLAG

RUN apt-get update && apt-get install -y --no-install-recommends gcc libc6-dev

RUN [ -n "$FLAG" ] || FLAG='nite{p0k3_y0ur_h34d_0ut_b3f0r3_n1t3l33k_d03s_1t_f0r_y0u}'; \
    printf '#include <stdio.h>\nint main(void){puts("%s");return 0;}\n' "$FLAG" > /tmp/readflag.c && \
    gcc -static -O2 -s -o /readflag /tmp/readflag.c

FROM debian:bookworm-slim@sha256:e67eeead736ff7bbe258ef088bff683635c561b1fcfefad0806c1df4ab49ce0e AS app

RUN apt-get update \
    && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
        python3 \
        coreutils \
    && rm -rf /var/lib/apt/lists/*

COPY d8 /usr/local/bin/d8
COPY server.py /opt/chall/server.py
COPY serve.sh /usr/local/bin/chall-serve
COPY --from=build /readflag /readflag

RUN chmod 0755 /usr/local/bin/d8 /usr/local/bin/chall-serve /opt/chall/server.py \
    && chmod 0111 /readflag

FROM pwn.red/jail@sha256:ee52ad5fd6cfed7fd8ea30b09792a6656045dd015f9bef4edbbfa2c6e672c28c

ENV JAIL_TIME=40 \
    JAIL_MEM=224M \
    JAIL_CPU=1000 \
    JAIL_PIDS=128 \
    JAIL_PORT=31337 \
    JAIL_CONNS=1

COPY --from=app / /srv

RUN mkdir -p /srv/app /srv/dev /srv/proc && \
    ln -s /usr/local/bin/chall-serve /srv/app/run

EXPOSE 31337
