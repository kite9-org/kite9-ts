# kite9-ts

Pure TypeScript monorepo port of [kite9-a-different-approach](../kite9-a-different-approach).

## Packages

Ordered roughly by build layer. **Depends on** lists only direct `@kite9/*` edges that are not already implied by another listed dependency.

| Package | Name | Depends on | Role |
| --- | --- | --- | --- |
| `packages/kite9-css` | `@kite9/css` | — | Style enums, `--kite9-*` properties, cascade readers |
| `packages/kite9-model` | `@kite9/model` | css | Diagram model interfaces + `LayoutData` |
| `packages/kite9-size` | `@kite9/size` | model | Measure elements (`ElementSizer` / DOM / authored CSS) |
| `packages/kite9-templating` | `@kite9/templating` | model | Light DOM → model + shadow paint |
| `packages/kite9-command` | `@kite9/command` | model | OT-oriented commands for collaborative HTML editing |
| `packages/kite9-ui` | `@kite9/ui` | command | Behaviour contract + shared UI (overlay, dragger, screen) |
| `packages/kite9-layout` | `@kite9/layout` | size, ui | RHD planarization; shared `Layout` placer contract |
| `packages/kite9-grid` | `@kite9/grid` | layout, templating | Directional / CSS-grid `arrangeGrid` → `LayoutData` |
| `packages/kite9-routes` | `@kite9/routes` | grid | Route connections over a placed grid → inflated `LayoutData` |
| `packages/kite9-test-template` | `@kite9/test-template` | templating, ui | Test templates, fixtures, functional harness helpers |
| `packages/kite9-ui-behaviours` | `@kite9/ui-behaviours` | ui | Select, context menu, styles/margins, resize |
| `packages/kite9-preview` | `@kite9/preview` | test-template, ui-behaviours | Scene demos, `applyLayout`, hosted functional suites + results UI |

## Pipeline

How light-DOM HTML becomes a painted shadow tree (and optional edit UI):

Boxes are **processes**; documents are **data** (theme colours, so they stay readable in light/dark mode).

```mermaid
flowchart TD
  command["commands\n@kite9/command"]
  html@{ shape: doc, label: "Light DOM HTML — kite9-diagram tree" }
  pack@{ shape: doc, label: "TemplatePack — @kite9/test-template" }
  create["createDiagram\n@kite9/templating"]
  model@{ shape: doc, label: "Diagram model — @kite9/model" }
  shadow@{ shape: doc, label: "Shadow chrome — SVG / foreignObject" }
  size["DomElementSizer\n@kite9/size"]
  layout["Layout\n@kite9/layout"]
  grid["arrangeGrid\n@kite9/grid"]
  data1@{ shape: doc, label: "LayoutData — tracks + placements" }
  routes["routeConnections\n@kite9/routes"]
  data2@{ shape: doc, label: "LayoutData — tracks + placements + routes" }
  apply["applyLayout\n@kite9/preview"]
  painted@{ shape: doc, label: "Positioned shadow DOM" }
  edit{"mode edit?"}
  behaviours["BehaviourPack\n@kite9/ui-behaviours"]
  
  html --> create
  pack --> create
  create --> model
  create --> shadow
  model --> size
  size --> grid
  layout --> grid
  model --> grid
  grid --> data1
  data1 --> routes
  model --> routes
  routes --> data2
  data2 --> apply
  shadow --> apply
  shadow --> size
  pack --> apply
  apply --> painted
  painted --> edit
  edit -->|yes| behaviours
  behaviours --> command
  command --> html
```

Scene demos (`bootScene`) often skip the measure → arrange → route steps and pass a fixture `LayoutData` straight into `applyLayout`. Functional boots and production layout runs use the full path.

**RHD** (`@kite9/layout`) is an alternate placer behind the same `Layout` contract as `arrangeGrid`; it is not yet wired into this paint path.

## Commands

```bash
pnpm install
pnpm build
pnpm test
pnpm test:coverage   # text + HTML reports under packages/*/coverage/

# Scene demos with edit behaviours (mode=edit)
pnpm --filter @kite9/preview start

# Functional suites hosted by preview (display + layout; needs Chromium)
pnpm --filter @kite9/preview test:functional

# Behaviour Playwright (after pnpm playwright:install)
pnpm --filter @kite9/ui-behaviours test:e2e
```

CI (`.github/workflows/ci.yml`) runs build, typecheck, `test:coverage`, preview functional (display + layout), and behaviour Playwright on push/PR, uploads LCOV to [Codecov](https://codecov.io) (report-only; see `codecov.yml`), and attaches HTML coverage as an artifact.

Add a repo secret `CODECOV_TOKEN` from the Codecov project settings after connecting the GitHub repo.
