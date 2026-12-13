# `@kite9/preview`

Scene demos, shared test fixtures, and functional test results in one Vite app. Diagram chrome comes from `@kite9/test-template`; `applyLayout` lives in `@kite9/templating`.

```bash
pnpm --filter @kite9/preview start
# same as: pnpm --filter @kite9/preview preview
```

Opens **http://127.0.0.1:5174/preview/index.html**.

| Page | URL |
| --- | --- |
| Scenes | http://127.0.0.1:5174/preview/index.html |
| Test results | http://127.0.0.1:5174/results/ |
| empty | http://127.0.0.1:5174/fixtures/html/empty.html |
| simple | http://127.0.0.1:5174/fixtures/html/simple.html |
| card | http://127.0.0.1:5174/fixtures/html/card.html |

When `<kite9-diagram mode="edit">`, `bootScene` applies the local `editablePack` (selectable, actionable, styleable, resizable). Click a selected element for the context menu; **Styles → Margins** opens overlay sizing.

The demo pages use the scene markup in `src/fixtures/` and saved layouts in
`fixtures/grid/`. Template unit tests reuse the card and empty scenes,
the `*-sized.json` layouts, and the model snapshots in `fixtures/json/`.
The original `empty.html` demo continues to use `fixtures/grid/empty.json`.

### Behaviour end-to-end tests

The behaviour specs stay in `@kite9/ui-behaviours`. They use Preview's shared
`e2e/` harness and `bootCardEditScene`, with the same card markup and layout
as the card demo.

### Functional tests

The specs in `test/functional/` use the Playwright harness in `src/functional/`
and the `@kite9/layout` + `@kite9/routes` paint pipeline:

```bash
pnpm --filter @kite9/preview test:functional      # CI test selection
pnpm --filter @kite9/preview test:functional:all  # every project
pnpm --filter @kite9/preview test:contradictions
pnpm --filter @kite9/preview test:prioritisation
pnpm --filter @kite9/preview test:grid         # former @kite9/grid suite
pnpm --filter @kite9/preview test:routes       # former @kite9/routes suite
pnpm --filter @kite9/preview test:thorough     # local
pnpm --filter @kite9/preview test:results      # /results/ UI + Accept
```

Artifacts: `outputs/{kind}/{suite}/{name}/`. For cases that compare against a baseline, accept from Results when the actual layout is correct.
