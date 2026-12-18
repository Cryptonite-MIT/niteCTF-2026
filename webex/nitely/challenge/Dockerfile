FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

RUN useradd --create-home --uid 10001 appuser

WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY . .
RUN mkdir -p /app/data \
    && chown -R appuser:appuser /app

ENV DATABASE=/app/data/nitely.sqlite3

EXPOSE 3000

USER appuser

CMD ["gunicorn", "--bind", "0.0.0.0:3000", "--workers", "1", "--threads", "16", \
     "--access-logfile", "-", "--error-logfile", "-", "index:app"]
