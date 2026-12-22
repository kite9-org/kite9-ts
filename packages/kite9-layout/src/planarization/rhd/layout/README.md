# RHD layout & placement

Given the binary **compound group** tree from [`../grouping/`](../grouping/README.md), `layoutRhd` in `src/layout.ts` places leaves in three steps:

1. Create unordered H/V **layers** via [`createLayers`](helpers/collect-link-layers.ts) (aligned compound merges).
2. Apply anything already decided at `FIXED_ON_CREATION` ([`applyDecidedConstraints`](helpers/collect-link-layers.ts)).
3. Decide remaining **compass polarity** (L/R/U/D) for open / `AXIS_FORCED` compounds top-down.

Paint `LayoutData` is a separate conversion (`rhdToLayoutData`) after those three steps.

## Directories

Imports flow downward (no upward deps):

```
queue  →  strategy  →  approach  →  layer
                ↘                ↗
                   helpers  →  layer
```

| Dir | Purpose |
|-----|---------|
| [`strategy/`](strategy/) | Top-down polarity walk (`DirectionLayoutStrategy` / `AbstractTopDown`); orchestrates queue + approach |
| [`approach/`](approach/) | Score/apply one compound polarity (`DirectionPlacementApproach`); reads/writes via `layer/` |
| [`queue/`](queue/) | Which compound to place next (`MostNetworkedFirstLayoutQueue`); used only by strategy |
| [`layer/`](layer/) | Live H/V `Layer` state (`LayerPlacementContext`) + pure scoring (`LayoutEvaluator`) — see [`layer/README.md`](layer/README.md) |
| [`helpers/`](helpers/) | Seed/apply decided layers, NGA dump, `rhdToLayoutData`; uses `layer/`, not strategy/approach |

## 1. Create layers

[`createLayers(top)`](helpers/collect-link-layers.ts) builds the initial H/V partitions:

```ts
createLayers(top) → { unorderedH, unorderedV, consumed }
```

`consumed` here is only the aligned directed compounds that **fused** layers (diagnostics). It is **not** what skips the polarity queue — that is `decided` from step 2.

Before polarity is decided, every leaf sits in exactly one **H** layer and one **V** layer. `createLayers` **seeds** each unique leaf as its own layer per axis, then **fuses** via aligned compounds (union-find; dual-parent DAGs do not duplicate leaves):

| Axis | What fuses leaf layers |
|------|------------------------|
| Unordered **H** | UP / DOWN / `VERTICAL` aligned compounds |
| Unordered **V** | LEFT / RIGHT / `HORIZONTAL` aligned compounds |
| Unaligned / wrong-axis / non-axis | Barrier — sides stay separate; no fuse across this node |

A joining compound fuses only when each side’s leaves already lie in a **single** component (inner aligned merges first). Unaligned / wrong-axis nodes never merge sides.

Each result bucket becomes a [`Layer`](layer/Layer.ts) in [`LayerPlacementContext`](layer/LayerPlacementContext.ts) (leaf → layer index). All layers begin in a single overlapping bucket for each dimension (`position` 0); later steps only **order** them relative to each other.

## 2. Apply decided constraints

[`applyDecidedConstraints(ctx, top)`](helpers/collect-link-layers.ts) walks the compound tree. Anything with `LayoutSetPoint.FIXED_ON_CREATION` that does not need a scored choice is handled here:

| Incoming state | Action |
|----------------|--------|
| Directed (L/R/U/D) `FIXED_ON_CREATION` | Always `applyLayout` (all side layers, no overlap gate) + **record decision** (no `PlacementApproach` / score matrix) |
| `null` `FIXED_ON_CREATION` | Decided, nothing to apply (no decision row) |
| `AXIS_FORCED` H/V / open `null` | Left for step 3 |

Directed applies add unit **before** constraints between the leaf layers of side A and side B (`Layer.addBefore`). Cycles are skipped. The tree walk is **bottom-up** (children before parents), so nested prescribed decisions appear first in the layer-decisions table and inner constraints are applied before outer ones.

Returns **`decided`**: every compound that was handled here. `layoutRhd` passes that list into [`AbstractTopDownLayoutStrategy`](strategy/AbstractTopDownLayoutStrategy.ts) so those groups are excluded from the polarity queue (they do not appear again as queue decisions).

## 3. Decide remaining compass polarity top-down

[`DirectionLayoutStrategy`](strategy/DirectionLayoutStrategy.ts) / [`AbstractTopDownLayoutStrategy`](strategy/AbstractTopDownLayoutStrategy.ts) walks the compound tree with [`MostNetworkedFirstLayoutQueue`](queue/MostNetworkedFirstLayoutQueue.ts), given **`decided`** from step 2:

1. Offer the **top** compound (`decided` compounds are `complete`d immediately without scoring, then their children are still offered — see below).
2. `poll` → score/apply that compound’s layout → **append** a decision row (after the prescribed ones from step 2).
3. `complete` (updates network scores for peers).
4. Offer compound **children** only (leaves are not queued).
5. Repeat until empty.

Compounds in `decided` are not queued for polarity, but their children are still offered so open axis-only descendants (e.g. `HORIZONTAL` under a decided `DOWN`) can be scored. Among ready peers, the queue prefers most networked (links into already-completed groups), then **`AXIS_FORCED` before open null**, then largest, then lowest group number. Readiness is owned by the queue: a group is ready when every parent from `Group.getParents()` is in `completedGroups` (both H and V parents when dual-parented).

Per non-decided compound:

| Incoming state | Action |
|----------------|--------|
| open `null` / `AXIS_FORCED` H/V | Score candidate polarities (hinted, reverse, rotates filtered to allowed axis); pick best; apply |

**Open / `AXIS_FORCED`:** score via [`LayoutEvaluator`](layer/LayoutEvaluator.ts) + [`DirectionPlacementApproach`](approach/DirectionPlacementApproach.ts). **skip** `applyLayout` when A and B share no live **(h,v)** cell (2D leaf overlap) or no shared rank on the decision axis — except **`AXIS_FORCED`**, which always applies. Otherwise build a **link-count matrix** on the overlapping-rank slice first: rows/cols are Above/Left, one slot per (side, live rank) with co-located same-side layers combined (A before B on ties), and Below/Right; cells are undirected `numberOfLinks`. Then score A-before-B / B-before-A by assigning positions (min-normalize each side, gap 1; Above/Left at `min−1`, Below/Right at `max+1`) and summing `links[i][j] * |pos_i−pos_j|`. Lower is better; ties break on 2D leaf overlap then “natural” hint. Decisions persist `hMatrix` / `vMatrix` for each axis that was scored, `addedConstraints` for the before-edges that decision newly inserted, and `constraintAttempts` for every newly considered edge, including cycle skips (including container lift).

Committing a chosen polarity uses `applyLayout` / `Layer.addBefore` on the overlapping-rank layers for normal compounds; **`AXIS_FORCED` uses all side layer ids** (no overlap filter). After steps 2–3, `Layer.position` is already a dense-enough rank on each axis; [`output()`](layer/README.md) buckets those ranks into `hOrder`/`vOrder` and per-leaf `(x,y)` when building the placement result.

## After placement → `LayoutData`

[`rhd-to-layout-data.ts`](helpers/rhd-to-layout-data.ts) reads the placed ranks (`Layer.position` per leaf on H and V) plus the compound tree and emits `@kite9/model` `LayoutData`:

- Grid size from max leaf ranks
- Element placements (cols/rows spanned by each connected rectangular)
- Debug: ordered/unordered layers, NGA before/after placement logs, layer decisions

That `LayoutData` is what paint and routing consume (`layout()` in `src/layout.ts` is `rhdToLayoutData(layoutRhd(diagram))`).
