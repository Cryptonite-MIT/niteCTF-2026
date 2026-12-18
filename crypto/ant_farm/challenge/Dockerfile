FROM sagemath/sagemath:10.3
USER root
RUN apt-get update && apt-get install -y socat && rm -rf /var/lib/apt/lists/*
RUN sage --pip install pycryptodome
COPY server.py exchange.py secret.py /home/nite/
WORKDIR /home/nite

RUN printf '#!/bin/sh\nexec sage --python -u /home/nite/server.py\n' > /home/nite/run.sh && chmod +x /home/nite/run.sh

EXPOSE 5000
CMD ["socat", "-T300", "TCP-LISTEN:5000,reuseaddr,fork", "EXEC:/home/nite/run.sh,stderr"]
