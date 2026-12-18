FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
RUN useradd --uid 10001 --no-create-home --shell /usr/sbin/nologin crawler
WORKDIR /app
COPY server/proto.py server/server.py server/entrypoint.py server/slots_wire.json ./
VOLUME /data
EXPOSE 7777
ENTRYPOINT ["python3", "/app/entrypoint.py"]
