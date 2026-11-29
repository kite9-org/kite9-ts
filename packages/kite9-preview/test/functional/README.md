# Functional tests (hosted by `@kite9/preview`)

Former `@kite9/layout` Playwright suites. They live here because the paint pipeline needs `@kite9/grid` + `@kite9/routes`, which depend on `@kite9/layout` and cannot be dependencies of that package.

| Suite | Path | CI | Notes |
| --- | --- | --- | --- |
| **display** | `display/` | yes | Constraints + expected JSON baselines |
| **layout** | `layout/` | yes | Constraints only |
| **thorough** | `thorough/` | local | HTML fixtures under `thorough/fixtures/` |
| **performance** | `performance/` | local | Timed generators |

Boot: `arrangeGrid` → `routeConnectionsWithGraph` → `applyLayout`.

```bash
pnpm --filter @kite9/preview test:functional      # display + layout
pnpm --filter @kite9/preview test:display
pnpm --filter @kite9/preview test:thorough
pnpm --filter @kite9/preview test:results         # /results/ UI
```

Artifacts: `outputs/{kind}/{suite}/{name}/`.
