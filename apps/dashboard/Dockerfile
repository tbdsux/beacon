# syntax=docker/dockerfile:1
# Build from the repo root: docker build -f apps/dashboard/Dockerfile .
FROM node:24-bookworm-slim AS base
RUN npm install -g pnpm@12.16.1 turbo@2.11.13
WORKDIR /app

FROM base AS prune
COPY . .
RUN turbo prune @beacon/dashboard --docker

FROM base AS build
COPY --from=prune /app/out/json/ .
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store pnpm install --frozen-lockfile
COPY --from=prune /app/out/full/ .
COPY tsconfig.base.json ./
RUN pnpm --filter @beacon/dashboard build

FROM node:24-bookworm-slim
ENV NODE_ENV=production PORT=3000 EXPORTS_DIR=/data/exports
# Same UID as the worker so both can use the shared exports volume.
RUN useradd --uid 10001 --no-create-home --shell /usr/sbin/nologin appuser && install -d -o appuser /data/exports
WORKDIR /app
# Root-owned: the app cannot modify its own code.
COPY --from=build /app/apps/dashboard/.output ./.output
USER appuser
EXPOSE 3000
# bash's /dev/tcp instead of a Node process per probe (the slim image has no curl).
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s \
  CMD ["bash", "-c", "exec 3<>/dev/tcp/127.0.0.1/3000 && printf 'GET /api/health HTTP/1.0\\r\\nHost: localhost\\r\\n\\r\\n' >&3 && head -n1 <&3 | grep -q '^HTTP/1.. 200'"]
CMD ["node", ".output/server/index.mjs"]
