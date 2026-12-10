# Functional tests (hosted by `@kite9/preview`)

| Suite | Letter | Path | CI | Notes |
| --- | --- | --- | --- | --- |
| **display** | D | `display/` | yes | Constraints + `{kind}/expected/` baselines |
| **layout** | L | `layout/` | yes | Constraints only |
| **contradictions** | C | `contradictions/` | except `@local` | Intentional and unintended contradictions; imported Thorough regressions run locally |
| **prioritisation** | — | `prioritisation/` | local | Chromium diagrams for merge-priority regressions; no baselines |
| **grid** | G | `grid/` | local | Former `@kite9/grid` directional fixtures |
| **routes** | R | `routes/` | local | Former `@kite9/routes` suite |
| **thorough** | T | `thorough/` | local | HTML fixtures under `thorough/fixtures/` |
| **performance** | P | `performance/` | local | Timed generators |

Naming: `Test{Letter}{NN}{Name}.spec.tsx` (suite files from `01`); cases `test_{letter}{nn}_{mm}_{Name}` (from `01` within each file). Baselines: `{kind}/expected/{case}.json`.

The shared harness in `../../src/functional/` runs the browser boot:
`layoutRhd` / `rhdToLayoutData` (`@kite9/layout`) → `routeConnectionsWithGraph` → `applyLayout`.

```bash
pnpm --filter @kite9/preview test:functional      # display + layout + non-local contradictions
pnpm --filter @kite9/preview test:display
pnpm --filter @kite9/preview test:contradictions  # entire suite, including imported Thorough cases
pnpm --filter @kite9/preview test:prioritisation
pnpm --filter @kite9/preview test:grid
pnpm --filter @kite9/preview test:routes
pnpm --filter @kite9/preview test:thorough
pnpm --filter @kite9/preview test:results         # /results/ UI
```

Artifacts: `outputs/{kind}/{suite}/{name}/`.
