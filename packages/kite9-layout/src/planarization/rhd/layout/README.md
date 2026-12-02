# RHD layout & placement

Given the binary **compound group** tree from [`../grouping/`](../grouping/README.md), `layoutRhd` in `src/layout.ts`:

1. Create unordered H/V **layers** via [`createLayers`](collect-link-layers.ts) (aligned compound merges).
2. Apply directed polarities from the **`consumed`** list as layer before-constraints.
3. Decide remaining **compass polarity** (L/R/U/D) for open compounds top-down.
4. Convert to paint `LayoutData` via `rhdToLayoutData` (leaf `x`/`y` from `Layer.position`).

## 1. Create layers

[`createLayers(top)`](collect-link-layers.ts) builds the initial H/V partitions and returns the compounds those partitions **consumed**:

```ts
createLayers(top) → { unorderedH, unorderedV, consumed }
```

Before polarity is decided, every leaf sits in exactly one **H** layer and one **V** layer. `createLayers` **seeds** each unique leaf as its own layer per axis, then **fuses** via aligned compounds (union-find; dual-parent DAGs do not duplicate leaves):

| Axis | What fuses leaf layers |
|------|------------------------|
| Unordered **H** | UP / DOWN / `VERTICAL` aligned compounds |
| Unordered **V** | LEFT / RIGHT / `HORIZONTAL` aligned compounds |
| Unaligned / wrong-axis / non-axis | Barrier — sides stay separate; no fuse across this node |

A joining compound fuses only when each side’s leaves already lie in a **single** component (inner aligned merges first). Unaligned / wrong-axis nodes never merge sides.

Each result bucket becomes a [`Layer`](Layer.ts) in [`LayerPlacementContext`](LayerPlacementContext.ts) (leaf → layer index). All layers begin in a single overlapping bucket for each dimension (`position` 0); later steps only **order** them relative to each other.

`consumed` is only **directed** (L/R/U/D) aligned compounds that fused into layers. Axis-only `HORIZONTAL` / `VERTICAL` may still join layers but stay off `consumed` so step 3 can pick polarity. Step 3 skips `consumed` (it does not re-check `aligned`).

## 2. Apply `consumed` constraints

[`applyConsumedConstraints`](collect-link-layers.ts) iterates the **`consumed`** list from step 1, calls `LayerPlacementContext.applyLayout` for each directed polarity, and records a layer decision (so the positions UI shows these constraints before scored placement).

Each call adds unit **before** constraints between the leaf layers of side A and side B (`Layer.addBefore`). Cycles are skipped. Those forward edges push later layers to `position >= earlier.position + 1`.

`consumed` is already restricted to directed (L/R/U/D) aligned compounds, so this pass does not touch open `null` / `HORIZONTAL` / `VERTICAL` groups (those stay for step 3). Unaligned directed `ON_CREATION` compounds are not in `consumed` — step 3 still applies them when polled (`commitDirected`).

## 3. Decide remaining compass polarity top-down

[`DirectionLayoutStrategy`](DirectionLayoutStrategy.ts) / [`AbstractTopDownLayoutStrategy`](AbstractTopDownLayoutStrategy.ts) walks the compound tree with [`MostNetworkedFirstLayoutQueue`](MostNetworkedFirstLayoutQueue.ts), given `consumed` from `createLayers`:

1. Offer the **top** compound (`consumed` compounds are completed immediately, then their children are still offered — see below).
2. `poll` → decide or acknowledge that compound’s layout.
3. `complete` (updates network scores for peers).
4. Offer compound **children** only (leaves are not queued).
5. Repeat until empty.

Compounds in `consumed` are not queued for polarity (directed constraints already applied in steps 1–2), but their children are still offered so open axis-only descendants (e.g. `HORIZONTAL` under a consumed `DOWN`) can be decided. Among ready peers, the queue prefers most networked (links into already-completed groups), then largest, then lowest group number. Readiness uses `GroupAxis.isReadyToPosition` (both H and V parent compounds completed when dual-parented).

Per non-consumed compound, action follows `layout` stamped at grouping — see [grouping README compound layout](../grouping/README.md#compound-layout):

| Incoming state | Action |
|----------------|--------|
| Directed (unaligned `ON_CREATION`) | Apply now (`commitDirected`); continue to children |
| `null` + `ON_CREATION` (X/Y recombine) | No polarity; mark done, continue to children |
| `null` / `HORIZONTAL` / `VERTICAL` | Score candidate polarities (hinted, reverse, rotates filtered to allowed axis); pick best; apply |

Scoring ([`LayoutEvaluator`](LayoutEvaluator.ts) via [`DirectionPlacementApproach`](DirectionPlacementApproach.ts)): **skip** `applyLayout` when A and B share no live **(h,v)** cell (2D leaf overlap) or no shared rank on the decision axis. Otherwise only the **overlapping-rank tie slice** of each side is scored: build a **position map** for that slice (min-normalize, place sides adjacent with gap 1). Score links **incident to overlap-slice leaves** (including to non-overlap siblings on the same compound side): both ends in the overlap → `numberOfLinks * |pos(from)−pos(to)|`; one end outside → distance from `from` to the near edge of the placed span when dest is above/below the shared live interval. Lower is better; ties break on 2D leaf overlap then “natural” hint.

Committing a chosen polarity uses `applyLayout` / `Layer.addBefore` on the same overlapping-rank layers only (non-overlapping depth on either side is left alone). After steps 2–3, `Layer.position` is already a dense-enough rank on each axis (final densify happens when building `LayoutData`).

## 4. Convert to `LayoutData`

[`rhd-to-layout-data.ts`](rhd-to-layout-data.ts) reads the placed ranks (`Layer.position` per leaf on H and V) plus the compound tree and emits `@kite9/model` `LayoutData`:

- Grid size from max leaf ranks
- Element placements (cols/rows spanned by each connected rectangular)
- Debug: ordered/unordered layers, NGA before/after placement logs, layer decisions

That `LayoutData` is what paint and routing consume.
