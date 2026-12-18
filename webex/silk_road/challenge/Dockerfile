FROM mcr.microsoft.com/playwright/python:v1.64.1-noble

WORKDIR /challenge

RUN python -m pip install --no-cache-dir \
    'playwright==1.64.1' \
    'Flask>=3.1,<4' \
    'gunicorn==26.2.0' \
    'h11==0.16.0'

COPY app.py proxy.py bot.py start.sh /challenge/
ENV PYTHONUNBUFFERED=1

EXPOSE 9090

CMD ["bash", "/challenge/start.sh"]
