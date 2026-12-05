# syntax=docker/dockerfile:1
# Build from the repo root: docker build -f apps/worker/Dockerfile .
FROM node:24-bookworm-slim AS base
RUN npm install -g pnpm@12.16.1 turbo@2.11.13
WORKDIR /app

FROM base AS prune
COPY . .
RUN turbo prune @beacon/worker --docker

FROM base AS build
COPY --from=prune /app/out/json/ .
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store pnpm install --frozen-lockfile
COPY --from=prune /app/out/full/ .
COPY tsconfig.base.json ./
RUN pnpm --filter @beacon/worker build

FROM node:24-bookworm-slim
ENV NODE_ENV=production EXPORTS_DIR=/data/exports
RUN useradd --uid 10001 --no-create-home --shell /usr/sbin/nologin appuser && install -d -o appuser /data/exports
WORKDIR /app
COPY --from=build /app/apps/worker/dist/index.mjs ./index.mjs
USER appuser
# index.mjs touches the heartbeat every 30s once started, and only while Redis answers.
HEALTHCHECK --interval=30s --start-period=30s CMD ["sh","-c","[ -n \"$(find /tmp/worker-heartbeat -mmin -2 2>/dev/null)\" ]"]
# node is PID 1 and handles SIGTERM itself: in-flight jobs finish before exit.
CMD ["node", "index.mjs"]
