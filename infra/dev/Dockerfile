# syntax=docker/dockerfile:1
# Development images for docker-compose.dev.yml: toolchains only. The source is bind-mounted
# from the host so edits hot-reload; node_modules live in named volumes (Linux binaries).
FROM node:24-bookworm-slim AS node
RUN npm install -g pnpm@12.16.1
WORKDIR /app

FROM golang:1.27-bookworm AS go
# air rebuilds and restarts the ingest binary when Go files or the tracker bundle change.
RUN go install github.com/air-verse/air@v1.67.4
WORKDIR /src
