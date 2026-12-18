FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    N26_BIND=0.0.0.0 \
    N26_PORT=1337 \
    N26_RUN_LIMIT=0 \
    N26_MAX_CONN=256 \
    N26_DB=/tmp/runs.sqlite3 \
    N26_FLAG="nite{1_r34d_4_t0ngu3_th4t_d13d_w1th_m3}"

RUN useradd --system --uid 10001 --no-create-home --shell /usr/sbin/nologin n26

WORKDIR /opt/n26
COPY service/ service/
RUN chmod -R a-w service

USER n26
EXPOSE 1337

CMD ["python3", "/opt/n26/service/server.py"]
