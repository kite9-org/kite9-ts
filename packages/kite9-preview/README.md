# `@kite9/preview`

Scene demos + functional test results in one Vite app. Also owns `applyLayout` (paint `LayoutData` onto a diagram) and `bootCardEditScene` for behaviour e2e.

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

### Functional tests

Display / layout / thorough / performance suites (formerly under `@kite9/layout`) run here with the `@kite9/grid` + `@kite9/routes` paint pipeline:

```bash
pnpm --filter @kite9/preview test:functional   # display + layout (CI)
pnpm --filter @kite9/preview test:thorough     # local
pnpm --filter @kite9/preview test:results      # /results/ UI + Accept
```

Artifacts: `outputs/{kind}/{suite}/{name}/`. Accept baselines from the Display / Layout / Grid / Routes tabs when actual differs from expected.
