# Layer placement state

Live H/V **layer** constraints after [`createLayers`](../helpers/collect-link-layers.ts). Strategy and approach call into this package; the three-step placement pipeline lives in [`../README.md`](../README.md).

## Files

| File | Role |
|------|------|
| [`Layer.ts`](Layer.ts) | Position node + `addBefore` / `canAddBefore` (SO-style forward constraints) |
| [`LayerPlacementContext.ts`](LayerPlacementContext.ts) | Dual-axis state, overlap helpers, compound `applyLayout`, `output()`, decisions |
| [`LayoutEvaluator.ts`](LayoutEvaluator.ts) | Pure score matrices for open / `AXIS_FORCED` polarity |

## Layer model (current)

- Each leaf has one **H** layer id and one **V** layer id (`hLayerOf` / `vLayerOf`).
- H layers order columns (LEFT/RIGHT); V layers order rows (UP/DOWN).
- Every `Layer` starts at `position` 0. `addBefore(other)` requires `other.position >= this.position + 1`; cycles are skipped via `canAddBefore`.
- With `+1` propagation from a shared zero baseline, live positions stay `{0..max}` (no holes).
- [`constrainSides`](LayerPlacementContext.ts) adds cartesian before-edges: RIGHT/DOWN → A before B; LEFT/UP → reverse.
- **Overlap filter** ([`overlappingLayerIds`](LayerPlacementContext.ts)): only layers whose live `position` is in `positions(A) ∩ positions(B)` (the tie slice polarity is meant to break).
- Today’s compound [`applyLayout(gg, layout)`](LayerPlacementContext.ts) orders leaf layers of `gg.a` vs `gg.b` only — **no container-hierarchy lift yet**.

```mermaid
flowchart LR
  Ha[H layers of A]
  Hb[H layers of B]
  Ha -->|"addBefore if RIGHT"| Hb
```

## `AXIS_FORCED` / `forceAllSides`

Behaviour today in [`DirectionPlacementApproach.choose`](../approach/DirectionPlacementApproach.ts) and `applyLayout`:

| Set-point | When evaluator skips (no 2D overlap / no shared rank) | Overlap filter on apply |
|-----------|------------------------------------------------------|-------------------------|
| Open `null` | Do **not** call `applyLayout` | Tie slice only (if applied) |
| `AXIS_FORCED` | Still apply chosen polarity | **Off** — all side layers |
| `FIXED_ON_CREATION` | Applied in step 2, always all sides | Off |

`AXIS_FORCED` means grouping already committed the axis (H or V) but not compass polarity. Placement must still pin L/R or U/D. Snap `forceAllSides` **before** `super.choose()` (which upgrades the set-point to `PLACEMENT_APPROACH`), then call `applyLayout(..., forceAllSides)` even when `skipped`. Without that, the overlap filter would add zero edges when ranks do not yet overlap, and a skipped score would mean “never constrain.”

## `output()`

Formerly `densify`. Builds the placement result after constraints:

1. Bucket co-located layer ids into `hOrder` / `vOrder` by sorted unique `Layer.position`.
2. Map each leaf via `hLayerOf` / `vLayerOf` → that rank → `position` `(x, y)`.

[`rhdToLayoutData`](../helpers/rhd-to-layout-data.ts) uses `hOrder`/`vOrder` with `unorderedH`/`V` for ordered debug layers, and `position` for element spans. (`hLayerOf`/`vLayerOf` on the result object are unused after return today.) Internal helper `densifyOrder` remains the rank-bucketing step.

## Scoring vs applying

[`LayoutEvaluator`](LayoutEvaluator.ts) builds link-count matrices on shared ranks (with 2D / shared-rank skip gates used by approach). Committing still goes through `applyLayout` → `constrainSides`.

## Intended: recursive `applyLayout(c1, c2, layout)`

**Not implemented yet.** Target primitive on `LayerPlacementContext`: order **all contents** of rectangular `c1` before (or after) **all contents** of `c2` on the axis of `layout`, then walk toward the LCA by lifting **only the deeper** container (`getDepth()`).

### Gate: `sharesLiveRank(layers, idsA, idsB): boolean`

True iff the two layer-id sets share at least one live `Layer.position` (non-empty tie slice — same intersection as `overlappingLayerIds`):

```
sharesLiveRank(layers, idsA, idsB):
  posA = { layers[id].position for id in idsA if layer exists }
  posB = { layers[id].position for id in idsB if layer exists }
  return posA ∩ posB is non-empty
```

- `overlappingLayerIds` — filter both sets down to that intersection (used inside `constrainSides` when `useOverlapFilter`).
- `sharesLiveRank` — boolean early-out before content `constrainSides` at this level. Recursion still continues up the hierarchy.

### Algorithm (layout DOWN between `gn1` and `gn2`)

`DOWN` ⇒ gn1 above gn2 (`aFirst === true`). Axis layers are V.

```
applyLayout(c1, c2, layout):
  // 1. Content constraint
  layers = axis layers for layout
  ids1 = layer ids of all leaves under c1
  ids2 = layer ids of all leaves under c2
  if sharesLiveRank(layers, ids1, ids2):
    constrainSides(layers, ids1, ids2, aFirstForLayout(layout), useOverlapFilter=true)

  // 2. Hierarchy — lift the deeper (lowest) side only
  if c1 === c2: return
  d1 = c1.getDepth(); d2 = c2.getDepth()
  if d1 > d2:
    p1 = parentContainer(c1); if p1 == null: return
    applyLayout(p1, c2, layout); return
  if d2 > d1:
    p2 = parentContainer(c2); if p2 == null: return
    applyLayout(c1, p2, layout); return
  // same depth: both step to parents
  p1 = parentContainer(c1); p2 = parentContainer(c2)
  if p1 == null or p2 == null: return
  if p1 === p2: return             // were siblings under common parent
  applyLayout(p1, p2, layout)
```

Why depth / lift-deepest: if `c1` is nested deeper than `c2`, replacing both with `parent(c1)` and `parent(c2)` can skip the level where `c2` is still the correct sibling branch. Equalize depth first (always promote the deeper node), then climb in lockstep. Nesting is handled the same way — the deeper side walks up until it meets the ancestor.

`getDepth()` already exists on diagram elements ([`AbstractDiagramElement.getDepth`](../../../common/elements/factory/AbstractDiagramElement.ts)); contradiction handling already compares container depths similarly.

```mermaid
flowchart TB
  start["applyLayout c1 c2 DOWN"]
  constr["constrain contents if sharesLiveRank"]
  cmp{"compare getDepth"}
  up1["applyLayout parent c1, c2"]
  up2["applyLayout c1, parent c2"]
  both["applyLayout parent c1, parent c2"]
  done["stop siblings or root"]
  start --> constr --> cmp
  cmp -->|"d1 greater"| up1
  cmp -->|"d2 greater"| up2
  cmp -->|"equal"| both
  both --> done
```

**Entry points (intended):**

- Leaves: `applyLayout(gn1, gn2, DOWN)` (or via immediate `leafContainer`s).
- Compound: existing `constrainSides` on `gg.a` / `gg.b` (with today’s `forceAllSides` rules), then recursive lift from containers involved in the cut.

### Constructor maps (required for the recursive API)

Today: `new LayerPlacementContext(unorderedH, unorderedV)`. For recursive `applyLayout(c1, c2, …)`, construction must also index (from those leaves + `leafContainer` / `getContainer()` / `getDepth()`):

| Index | Purpose |
|-------|---------|
| leaf → immediate `Rectangular` | Start of parent walk |
| `Rectangular` → parent `Rectangular \| null` | Hierarchy climb |
| `Rectangular` → leaf group numbers (or layer ids) under it | Transitive contents for `ids1` / `ids2` |

Implementing these maps and the recursive method is a follow-up; this README is the target shape.
