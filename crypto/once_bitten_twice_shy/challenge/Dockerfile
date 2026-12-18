FROM python:3.12-slim

RUN apt-get update && \
    apt-get install -y --no-install-recommends socat && \
    rm -rf /var/lib/apt/lists/*

RUN pip install --no-cache-dir pycryptodome gmpy2

RUN useradd -m -u 1000 ctf
WORKDIR /app

COPY chall.py .
RUN chown -R ctf:ctf /app

USER ctf
ENV PYTHONUNBUFFERED=1
ENV FLAG="nite{g00d_b0y_fbdefc2343}"

EXPOSE 1337

CMD ["socat", "TCP-LISTEN:1337,reuseaddr,fork", "EXEC:python3 -u /app/chall.py"]