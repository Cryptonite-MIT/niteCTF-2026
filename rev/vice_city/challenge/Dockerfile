FROM python:3.12-alpine AS app
RUN mkdir -p /challenge
WORKDIR /challenge
COPY server.py .

FROM pwn.red/jail

COPY --from=app / /srv
RUN mkdir -p /srv/app
COPY --chmod=555 ./run /srv/app/run

ENV JAIL_PORT=1337 \
    JAIL_MEM=50M \
    JAIL_TIME=300

ENV JAIL_ENV_FLAG="nite{4ll_y0u_h4d_7o_w45_g37_0n_7h3_d4mn_7r41n_CJ}"
