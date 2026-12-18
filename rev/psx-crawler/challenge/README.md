# psx-crawler > server-src

```
•  tree
.
├── Dockerfile
├── README.md
├── dim_key.hex
└── server
    ├── entrypoint.py
    ├── proto.py
    ├── server.py
    └── slots_wire.json

2 directories, 7 files
```

## Reset and Build commands

> reset
```bash
docker stop crawler
docker rm -f crawler
docker volume rm crawler-data
```

> build
```bash
docker build -t crawler-server .
```

## Local

```bash
docker run -d --name crawler -p 127.0.0.1:7777:7777 -v crawler-data:/data -e DIM_KEY="$(cat dim_key.hex)" crawler-server
```

Bridge: `--server localhost:7777`

## VM

Open TCP 7777 in the firewall / security group, then:

```bash
docker run -d --name crawler --restart unless-stopped -p 7777:7777 -v crawler-data:/data -e DIM_KEY="$(cat dim_key.hex)" crawler-server
```

Bridge: `--server <vm-host>:7777`

## test

```bash
docker logs crawler
```
