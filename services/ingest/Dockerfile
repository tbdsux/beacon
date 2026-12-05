# syntax=docker/dockerfile:1
# Build from the repo root: docker build -f services/ingest/Dockerfile .
FROM node:24-bookworm-slim AS base
RUN npm install -g pnpm@12.16.1 turbo@2.11.13
WORKDIR /app

FROM base AS prune
COPY . .
RUN turbo prune @beacon/tracker --docker

FROM base AS tracker
COPY --from=prune /app/out/json/ .
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store pnpm install --frozen-lockfile
COPY --from=prune /app/out/full/ .
COPY tsconfig.base.json ./
RUN pnpm --filter @beacon/tracker build

FROM golang:1.27-bookworm AS build
WORKDIR /src
COPY services/ingest/go.mod services/ingest/go.sum ./
RUN --mount=type=cache,target=/go/pkg/mod go mod download
COPY services/ingest/ ./
COPY --from=tracker /app/packages/tracker/dist/tracker.js ./internal/handler/assets/tracker.js
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
  CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/ingest ./cmd/ingest

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /out/ingest /usr/local/bin/ingest
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s CMD ["/usr/local/bin/ingest", "healthcheck"]
ENTRYPOINT ["/usr/local/bin/ingest"]
