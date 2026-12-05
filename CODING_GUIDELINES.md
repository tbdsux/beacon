# Beacon Coding Guidelines

Rules marked **(lint)** are enforced by `.oxlintrc.json` or `services/ingest/.golangci.yml`. Formatting is `oxfmt` (`.oxfmtrc.json`, also sorts imports) and `gofmt`. Run everything with:

```bash
pnpm check
```

`pnpm check` runs oxfmt + gofmt, oxlint, `tsc` for every workspace, workspace tests, `golangci-lint` and `go test -race`.

## 1. Core rules

### 1.1 React hooks

- `react/rules-of-hooks` and `react/exhaustive-deps` (oxlint's React plugin) are errors **(lint)**.
- Never call hooks conditionally, in loops or in nested callbacks.
- Custom hooks start with `use` and live in `hooks/use-*.ts` files.

### 1.2 Context over prop drilling

- Do not pass the same prop through more than 2 component layers.
- Use small, feature-scoped providers (`AnalyticsFilterProvider`, `WebsiteProvider`), not one global context.
- Prefer composition (`children`, slot props) for layout wrappers.
- Memoize provider values (`useMemo`/`useCallback`) or split state and actions into separate contexts.
- Every context ships a `useX()` hook that throws when used outside its provider.

### 1.3 Blank lines between logic blocks

Put an empty line before `if`/`for`/`while`/`switch`/`try`/`return`/`throw` and after every block statement.

- TypeScript: `@stylistic/padding-line-between-statements` **(lint)**.
- Go: `wsl_v5` + `nlreturn` **(lint)**.

```ts
if (!user) {
  throw new ORPCError("UNAUTHORIZED");
}

if (user.role !== "superadmin") {
  throw new ORPCError("FORBIDDEN");
}

return fetchUsers();
```

## 2. TypeScript (dashboard, worker, packages)

| Rule                  | Detail                                                                                                                                                                                                                                                                                                                            |
| :-------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Type safety           | `strict`, `noUncheckedIndexedAccess`, no explicit `any` **(lint)**. Parse unknown input with Zod at boundaries.                                                                                                                                                                                                                   |
| oRPC                  | One procedure per file in `server/routers/<feature>/<action>.ts`, aggregated only in `<feature>/_route.ts`.                                                                                                                                                                                                                       |
| Data fetching         | Never fetch in `useEffect`. Use oRPC + TanStack Query (`useQuery`/`useMutation`) or router loaders.                                                                                                                                                                                                                               |
| Derived state         | Compute during render (or `useMemo`). Never copy props or query data into `useState` via `useEffect`.                                                                                                                                                                                                                             |
| Forms                 | Forms with more than one input use `@tanstack/react-form` + Zod + the field wrappers in `components/form/`.                                                                                                                                                                                                                       |
| Early returns         | Prefer guard clauses; max nesting depth 3 **(lint)**.                                                                                                                                                                                                                                                                             |
| Naming                | `kebab-case` filenames **(lint)** (route files exempt), `PascalCase` components/types, `camelCase` functions/variables.                                                                                                                                                                                                           |
| Imports               | Sorted imports, `@/` aliases, no cycles **(lint)**. Client folders may only `import type` from `server/` **(lint)**.                                                                                                                                                                                                              |
| Parameterized queries | Never interpolate user input into SQL. Use Drizzle builders or ClickHouse `{name:Type}` query parameters.                                                                                                                                                                                                                         |
| Postgres migrations   | Only through drizzle-kit: edit `packages/db-postgres/src/schema`, then `pnpm --filter @beacon/db-postgres db:generate --name <change>`. Hand-written SQL (triggers, seed rows) goes in a file created by `db:generate --custom --name <change>`. Never create, rename, edit or delete generated SQL or `meta/` snapshots by hand. |
| Worker jobs           | Validate `job.data` with Zod in the processor, keep handlers idempotent, use bounded exponential backoff, `worker.close()` on exit.                                                                                                                                                                                               |

## 3. Go (ingest service)

| Rule              | Detail                                                                                                                 |
| :---------------- | :--------------------------------------------------------------------------------------------------------------------- |
| Errors            | Never ignore errors; wrap with `fmt.Errorf("action: %w", err)`. No `panic` in handlers or workers **(lint)**.          |
| Context           | `ctx context.Context` is the first parameter of I/O functions; never store it in structs **(lint)**.                   |
| Resource cleanup  | Close bodies and rows; cap request bodies with `http.MaxBytesReader` **(lint)**.                                       |
| Concurrency       | No unbounded goroutines per request; bounded channels; drain on `SIGINT`/`SIGTERM`; tests run with `-race`.            |
| Logging & privacy | `log/slog` JSON only. Never log visitor IPs or raw request payloads.                                                   |
| Static analysis   | `govet`, `staticcheck`, `gosec`, `revive`, `gocritic` **(lint)**.                                                      |
| Boundaries        | All code under `internal/`; handlers stay thin (decode → validate → call service → respond), no SQL inside `handler/`. |
