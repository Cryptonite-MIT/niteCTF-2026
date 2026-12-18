FROM debian:bookworm-slim@sha256:e67eeead736ff7bbe258ef088bff683635c561b1fcfefad0806c1df4ab49ce0e AS build

ARG FLAG

RUN apt-get update && apt-get install -y --no-install-recommends gcc libc6-dev

RUN [ -n "$FLAG" ] || FLAG='nite{R3l471v3ly_51mpl3_V8_Ch4ll}'; \
    printf '#include <stdio.h>\nint main(void){puts("%s");return 0;}\n' "$FLAG" > /tmp/readflag.c && \
    gcc -static -O2 -s -o /readflag /tmp/readflag.c

FROM debian:bookworm-slim@sha256:e67eeead736ff7bbe258ef088bff683635c561b1fcfefad0806c1df4ab49ce0e AS app

COPY d8 /usr/local/bin/d8
COPY service.js /opt/justav8chall/service.js
COPY serve.sh /usr/local/bin/justav8chall-serve
COPY --from=build /readflag /readflag

RUN chmod 0755 /usr/local/bin/d8 /usr/local/bin/justav8chall-serve && \
    chmod 0111 /readflag

FROM pwn.red/jail@sha256:ee52ad5fd6cfed7fd8ea30b09792a6656045dd015f9bef4edbbfa2c6e672c28c

ENV JAIL_TIME=40 \
    JAIL_MEM=224M \
    JAIL_CPU=1000 \
    JAIL_PIDS=128 \
    JAIL_PORT=31337 \
    JAIL_CONNS=1

COPY --from=app / /srv

RUN mkdir -p /srv/app /srv/dev /srv/proc && \
    ln -s /usr/local/bin/justav8chall-serve /srv/app/run

EXPOSE 31337
