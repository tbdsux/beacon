# syntax=docker/dockerfile:1
# One-shot schema migrator. Build from the repo root: docker build -f infra/migrate/Dockerfile .
FROM node:24-bookworm-slim AS base
RUN npm install -g pnpm@12.16.1 turbo@2.11.13
WORKDIR /app

FROM base AS prune
COPY . .
RUN turbo prune @beacon/migrate --docker

FROM base AS build
COPY --from=prune /app/out/json/ .
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store pnpm install --frozen-lockfile
COPY --from=prune /app/out/full/ .
COPY tsconfig.base.json ./
RUN pnpm --filter @beacon/migrate build

FROM node:24-bookworm-slim
ENV NODE_ENV=production MIGRATIONS_ROOT=/app
WORKDIR /app
COPY --from=build /app/infra/migrate/dist/index.mjs ./index.mjs
COPY packages/db-postgres/migrations ./packages/db-postgres/migrations
COPY infra/clickhouse/migrations ./infra/clickhouse/migrations
USER node
CMD ["node", "index.mjs"]
