FROM python:3.11-slim
 
RUN apt-get update && apt-get install -y socat && pip install pycryptodome
 
WORKDIR /app
COPY challenge.py ./
COPY secret.py ./
 
EXPOSE 1337
CMD ["socat", "TCP-LISTEN:1337,reuseaddr,fork", "EXEC:python3 -u /app/challenge.py"]

# test
