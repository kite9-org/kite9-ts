# Layer placement state

Live H/V **layer** constraints after [`createLayers`](../helpers/collect-link-layers.ts). Strategy and approach call into this package; the three-step placement pipeline lives in [`../README.md`](../README.md).

## Layer model

- Each leaf has one **H** layer id and one **V** layer id (`hLayerOf` / `vLayerOf`).
- H layers order columns (LEFT/RIGHT); V layers order rows (UP/DOWN).
- Every `Layer` starts at `position` 0. `addBefore(other)` requires `other.position >= this.position + 1`; cycles are skipped via `canAddBefore`.
- With `+1` propagation from a shared zero baseline, live positions stay `{0..max}` (no holes).
- **Overlap filter** ([`overlappingLayerIds`](layer-functions.ts)): only layers whose live `position` is in `positions(A) ∩ positions(B)` (the tie slice polarity is meant to break).
- [`sharesLiveRank`](layer-functions.ts): boolean “intersection non-empty?”
- [`addSideConstraints`](layer-functions.ts) returns each newly considered edge. Already-present edges are omitted. `applied` is false when the edge would cycle. Placement records those attempts, plus container-lift attempts, on the decision as `constraintAttempts`, and the successful subset as `addedConstraints`.

```mermaid
flowchart LR
  Ha[H layers of A]
  Hb[H layers of B]
  Ha -->|"addBefore if RIGHT"| Hb
```

## Public entry: `applyLayout(gg, layout, forceAllSides?)`

Only public apply API. Call sites: step 2 decided constraints, strategy `commitDirected`, [`DirectionPlacementApproach.choose`](../approach/DirectionPlacementApproach.ts).

1. Resolve leaf sets of `gg.a` / `gg.b` and axis from `layout`. A `PERP_LINKED` compound uses only the endpoints of the cross-axis directed links.
2. Private `constrainSides`: `addSideConstraints` on those leaf layers (`forceAllSides` / grouping axis-only / closed directed disable overlap filter), then for each unique `leafContainer` pair `(ca, cb)` with `ca !== cb`, call private `applyLayoutContainers(ca, cb, layout)`.

## Axis-only / `forceAllSides`

| Incoming layout | When evaluator skips (no 2D overlap / no shared rank) | Overlap filter on compound edges |
|-----------------|------------------------------------------------------|----------------------------------|
| Open `null` | Do **not** call `applyLayout` when sides share no 2D leaf cell; from `CONTAINER_BOUNDS` apply if the trial reduces sibling container overlaps | Tie slice only (if applied) |
| Axis-only H/V from grouping | Same skip as open `null`; axis-only no longer forces apply | **Off** — all side layers |
| Closed directed from grouping | Applied in the purpose prescribed pass, always all sides | Off |
| `CONTAINER_ORDERING` with shared leaf containers | Apply each shared container's leaves with that container's port polarity | Same overlap rule as the compound |
| `PERP_LINKED` | Apply only the cross-axis linked endpoints | Same overlap rule as the compound |

Optional apply on `LAYERS` and `LAYER_ORDERING` is refused only for no 2D leaf overlap. From `CONTAINER_BOUNDS`, a chosen optional direction that worsens sibling container overlap is never applied, and optional ordering with no 2D leaf overlap applies only when the trial reduces those overlaps. Closed directed polarities still apply.

`forceAllSides` is read from the compound before `choose()` fills compass polarity. Container lift stays disabled. Sibling-box repair runs only in the `CONTAINER_BOUNDS` pass. Repair ignores compound polarity: it constrains every layer of one overlapping container against every layer of the other, trials `right`, `left`, `down`, then `up`, and keeps the first cycle-free direction that separates the two boxes.

## Constructor maps

Built once from unordered H/V leaves + `leafContainer` / `getContainer()`:

| Index | Purpose |
|-------|---------|
| leaf → immediate `Rectangular` | Start of container pairs after compound edges |
| `Rectangular` → parent `Rectangular \| null` | Hierarchy climb |
| `Rectangular` → leaf group numbers under it | Transitive contents for same-depth constrain |

## Recursive `applyLayoutContainers` (private)

Content constraints **only when `c1` and `c2` share `getDepth()`**. Unequal depth lifts the deeper side only. Missing parent throws `LogicException`.

```
applyLayoutContainers(c1, c2, layout):
  if c1 === c2: return          // same node, or climbed to common parent (were siblings)
  d1 = c1.getDepth(); d2 = c2.getDepth()
  if d1 > d2:
    p1 = parent(c1)
    if p1 == null: throw LogicException
    applyLayoutContainers(p1, c2, layout); return
  if d2 > d1:
    p2 = parent(c2)
    if p2 == null: throw LogicException
    applyLayoutContainers(c1, p2, layout); return
  // same depth only — content then climb
  ids1, ids2 = axis layer ids of transitive leaves under c1 / c2
  if sharesLiveRank(layers, ids1, ids2):
    addSideConstraints(..., useOverlapFilter=true)
  p1 = parent(c1); p2 = parent(c2)
  if p1 == null or p2 == null: throw LogicException
  applyLayoutContainers(p1, p2, layout)
```

```mermaid
flowchart TB
  pub["public applyLayout gg"]
  cs["private constrainSides"]
  rec["private applyLayoutContainers c1 c2"]
  pub --> cs
  cs -->|"before-edges then lift"| rec
  rec --> depthCmp{"same depth?"}
  depthCmp -->|"no: lift deeper only"| rec
  depthCmp -->|"yes"| edges["addBefore if sharesLiveRank"]
  edges --> climb["both parents"]
  climb --> rec
```

`getDepth()`: [`AbstractDiagramElement.getDepth`](../../../common/elements/factory/AbstractDiagramElement.ts).

## `output()`

Formerly `densify`. Builds the placement result after constraints:

1. Bucket co-located layer ids into `hOrder` / `vOrder` by sorted unique `Layer.position`.
2. Map each leaf via `hLayerOf` / `vLayerOf` → that rank → `position` `(x, y)`.

[`rhdToLayoutData`](../helpers/rhd-to-layout-data.ts) uses `hOrder`/`vOrder` with `unorderedH`/`V` for ordered debug layers, and `position` for element spans. Internal helper `densifyOrder` remains the rank-bucketing step.

## Scoring vs applying

[`LayoutEvaluator`](LayoutEvaluator.ts) builds link-count matrices on shared ranks. Committing goes through public `applyLayout` → private `constrainSides` → optional `applyLayoutContainers`.
