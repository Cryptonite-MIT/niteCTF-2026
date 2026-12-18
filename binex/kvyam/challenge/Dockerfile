FROM ubuntu:24.04

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update && apt-get install -y --no-install-recommends \
		qemu-system-x86 \
		socat \
		ca-certificates \
	&& rm -rf /var/lib/apt/lists/*

WORKDIR /opt/kvyam

COPY release /opt/kvyam/release
COPY ./*.sh /opt/kvyam/

RUN chmod +x /opt/kvyam/*.sh

EXPOSE 4444

STOPSIGNAL SIGTERM

ENTRYPOINT ["/opt/kvyam/entrypoint.sh"]
