#!/bin/bash
set -ex
pnpm build
podman build -t ttyt .
# Only replace the running container once the new image has built
podman rm --force --ignore ttyt
podman run -d \
  --name ttyt \
  -p 8000:8000 \
  -v ./prisma:/app/prisma \
  -v ./tmail/dist:/app/www \
  ttyt
# podman image prune