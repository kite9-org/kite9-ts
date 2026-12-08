# `@kite9/routes`

Route connections over a placed grid (`layout` → track graph → SSP) and return updated [`LayoutData`](../kite9-model/src/layout.ts) with inflated routing lanes, hubs, and `routes`.

## Terminology

| Term | Meaning |
|------|---------|
| **Track** | One axis-aligned routing channel at a fixed grid line (`after`). |
| **Seam** | A track on a content-cell boundary (between / outside cols or rows). `kind: "seam"`. |
| **Inner** | A track inside a container’s padding chrome. `kind: "inner"`. |
| **Stub** | Spur from a hub on a content edge onto the facing main track, then through traversable cells until a `PREVENT` border. `kind: "stub"`. Every stub gets an `after` id (`floor(alongKey*)`) but does **not** inflate a lane; route emission uses the owner’s inflated **edge cell** on the hub side as `{xi}`/`{yi}`. SSP may travel a stub only when the connection is incident to that owner (perimeter permeability). |
| **Terminal** | Glyph-edge partner of a stub (`kind: "terminal"`). Crosses the stub at the hub edge to form `terminalIntersection` — SSP seed/goal. Does not inflate a lane; omitted from emitted route vertices. |
| **Traversal tables** | Per content cell, whether a stub may travel H or V — from placement span + `getTraversalRule` (`PREVENT` clears the whole span, solid multi-cell body). Seams between a multi-cell PREVENT’s cells are punched so routes meet the perimeter. |
| **Segment** | A continuous usable run along a track (`from`…`to` on the perpendicular content index). Breaks split a track into segments. |
| **Intersection** | Crossing of one H track and one V track (graph node for SSP). |
| **Hub** | Edge (or port) terminal: glyph-side `terminalIntersection` (SSP start/end), stub spur, and facing T-junction. Single-cell edges get one mid-edge hub (`along=50`); multi-cell edges get **one mid-cell hub per content cell** along that edge so neighbours in each column/row can connect directly. |

A seam is a *kind of* track, not a section of one. Segments are the sections. Glyphs and containers live **inside** cells; they do not occupy seams.

## Algorithm

`routeConnections` / `routeConnectionsWithGraph`:

1. **Build track graph** — seams + container inners + H×V intersections; attach edge hubs (one mid-cell hub per content cell on multi-cell edges; glyph-side **terminal** intersection + stub + facing junction); build H/V **traversal tables**; **propagate stubs** through traversable cells; add **stub×stub** intersections; link colocated stub junctions.
2. **Route each connection** — terminals (hubs / ports) → shortest path on the intersection graph (SSP) → mark travelled tracks + facing stubs used.
3. **Inflate** — insert a routing-lane column/row for each used seam; remap placements and emit `GridVertex` routes (stub axes → owner edge cells; optional `track` debug label matches compaction PNG ids); keep all hubs for paint/compaction.

## API

```ts
import { layout } from "@kite9/layout";
import { DomElementSizer } from "@kite9/size";
import { routeConnections } from "@kite9/routes";

const placed = layout(diagram, new DomElementSizer());
const routed = routeConnections(diagram, placed);
```

## Tests

```bash
pnpm --filter @kite9/routes test:unit          # traversal tables, etc.
pnpm --filter @kite9/preview test:routes       # Playwright functionals (hosted by preview)
pnpm --filter @kite9/preview test:results      # /results/ — Routes tab + Accept
```

Functional fixtures live under `packages/kite9-preview/test/functional/routes/` (baselines in `routes/expected/`).
