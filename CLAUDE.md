# Agent skills

TanStack skills ship inside the installed packages. The `react-start` and `react-router` skills in `.claude/skills/` are entry points. When one names another skill as `<package>#<skill>` (for example `@tanstack/router-core#router-core/search-params`), load it with:

```bash
npx @tanstack/intent load <package>#<skill>
```

`npx @tanstack/intent list` shows every available skill. Load only the one for the area you are changing.

This project is on oRPC v2 beta (`@orpc/*@beta`), which the `orpc*` skills target. Use the v2 docs at https://orpc.dev, not https://v1.orpc.dev.
