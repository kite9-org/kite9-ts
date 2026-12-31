# RHD layout & placement

Given the binary **compound group** tree from [`../grouping/`](../grouping/README.md), `layoutRhd` in `src/layout.ts` places leaves in purpose order:

1. **LAYERS** — create unordered H/V **layers** via [`createLayers`](helpers/collect-link-layers.ts) from compounds whose purpose is `LAYERS`, then apply LAYERS directed polarities.
2. **LAYER_ORDERING** — apply cross-axis directed polarities, then score same-side compounds stacked along the side (`VERTICAL` on X-first, `HORIZONTAL` on Y-first).
3. **CONTAINER_BOUNDS** — apply axis-side polarities on the construction axis and other-side polarities on the ordering axis when the two ends have different container ids; refuse optional apply that worsens sibling container overlap; repair overlapping sibling container boxes by constraining every layer of one container against every layer of the other.
4. **CONTAINER_ORDERING** — score undirected, contents, same-container side joins, and remaining open polarity when the two ends have the same container ids; refuse optional apply that worsens sibling container overlap.

Paint `LayoutData` is a separate conversion (`rhdToLayoutData`) after those passes.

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
| [`layer/`](layer/) | Live H/V `Layer` state (`LayerPlacementContext`) + container boxes + pure scoring (`LayoutEvaluator`) — see [`layer/README.md`](layer/README.md) |
| [`helpers/`](helpers/) | Seed/apply decided layers, NGA dump, `rhdToLayoutData`; uses `layer/`, not strategy/approach |

## 1. Create layers

[`createLayers(top)`](helpers/collect-link-layers.ts) builds the initial H/V partitions:

```ts
createLayers(top) → { unorderedH, unorderedV, consumed }
```

`consumed` here is only the directed compounds that **fused** layers (diagnostics). It is **not** what skips the polarity queue — that is `decided` from the prescribed pass.

Before polarity is decided, every leaf sits in exactly one **H** layer and one **V** layer. `createLayers` **seeds** each unique leaf as its own layer per axis, then **fuses** via compounds whose purpose is `LAYERS` (union-find; dual-parent DAGs do not duplicate leaves):

| Axis | What fuses leaf layers |
|------|------------------------|
| Unordered **H** | UP / DOWN / `VERTICAL` compounds with purpose `LAYERS` |
| Unordered **V** | LEFT / RIGHT / `HORIZONTAL` compounds with purpose `LAYERS` |
| Other purpose / wrong-axis / non-axis | Barrier — sides stay separate; no fuse across this node |

A joining compound fuses only when each side’s leaves already lie in a **single** component (inner fusing merges first). Non-fusing / wrong-axis nodes never merge sides. A same-side neighbour merge also fuses the leaves that occupy the shared container side (left/right when joining H layers, up/down when joining V layers). An opposite-sides merge fuses the leaves on the two spanned sides (up/down when joining H layers, left/right when joining V layers), even when each child already spans more than one layer.

Each result bucket becomes a [`Layer`](layer/Layer.ts) in [`LayerPlacementContext`](layer/LayerPlacementContext.ts) (leaf → layer index). All layers begin in a single overlapping bucket for each dimension (`position` 0); later steps only **order** them relative to each other.

## 2–4. Purpose passes

Each purpose walks closed directed polarities bottom-up ([`applyDecidedConstraints`](helpers/collect-link-layers.ts)), then scores remaining compounds of that purpose with [`MostNetworkedFirstLayoutQueue`](queue/MostNetworkedFirstLayoutQueue.ts). Compounds of a later purpose are deferred so earlier-purpose descendants can still be placed.

| Incoming state | Action |
|----------------|--------|
| Directed closed polarity of this purpose | Always `applyLayout` (all side layers) + **record decision** |
| `null` closed non-layout (axis combine) | Decided, nothing to apply (no decision row) |
| Axis-only H/V / open `null` of this purpose | Scored in the purpose queue |

Directed applies add unit **before** constraints between the leaf layers of side A and side B (`Layer.addBefore`). A `PERP_LINKED` apply keeps only the endpoints of the cross-axis directed links, so a later join does not widen that order across every descendant of the two sides. Cycles are skipped. The positions view leaves **Induces cycle** blank on `LAYERS` rows; `LAYER_ORDERING` and later purposes record it. **Container check** stays blank until `CONTAINER_BOUNDS`; those rows and `CONTAINER_ORDERING` rows list overlapping sibling containers before and after the decision. The cell is red when the check blocked apply or a repair left overlap, otherwise green. **Evaluation** names a skip (`no leaf overlap` or `worse container overlap`) and is not treated as a failed assumption. `worse container overlap` is recorded only from `CONTAINER_BOUNDS`. **A** and **B** list the leaf labels that decision constrains, in the green and red boxes. **Leaf / col** is the leaf-overlap count and the column-overlap count. **Positions** is the leaf rank grid after that decision, with each leaf drawn as a 10×10 square labelled by group number.

Among ready peers, the queue prefers most networked (links into already-completed groups), then **axis-only H/V before open null**, then largest, then lowest group number. Readiness is owned by the queue: a group is ready when every parent from `Group.getParents()` is in `completedGroups` (both H and V parents when dual-parented). Later-purpose parents are marked complete for the current pass without applying their layout.

**Open / axis-only:** score via [`LayoutEvaluator`](layer/LayoutEvaluator.ts) + [`DirectionPlacementApproach`](approach/DirectionPlacementApproach.ts). **skip** `applyLayout` when A and B share no live **(h,v)** cell (2D leaf overlap) or no shared rank on the decision axis. Axis-only H/V no longer forces apply. From `CONTAINER_BOUNDS`, a chosen optional direction that worsens sibling container overlap is never applied, and a no-leaf-overlap apply is allowed only when the trial reduces those overlaps. Otherwise build a **link-count matrix** on the overlapping-rank slice first: rows/cols are Above/Left, one slot per (side, live rank) with co-located same-side layers combined (A before B on ties), and Below/Right; cells are undirected `numberOfLinks`. Then score A-before-B / B-before-A by assigning positions (min-normalize each side, gap 1; Above/Left at `min−1`, Below/Right at `max+1`) and summing `links[i][j] * |pos_i−pos_j|`. Lower is better; ties break on 2D leaf overlap then “natural” hint. Decisions persist `hMatrix` / `vMatrix` for each axis that was scored, `addedConstraints` for the before-edges that decision newly inserted, `constraintAttempts` for every newly considered edge, including cycle skips, plus purpose-specific container membership and sibling-overlap pairs before and after `CONTAINER_BOUNDS` / `CONTAINER_ORDERING` decisions, `layoutSkipReason` when apply is refused, and `leafPositions` for the live leaf ranks after the decision.

## Container boxes

[`LayerPlacementContext`](layer/LayerPlacementContext.ts) keeps a live rank box per container. Sibling containers must not have overlapping bounded areas of their leaves.

- `CONTAINER_BOUNDS`: side-container ids of A and B differ. After the bounds pass, overlapping sibling boxes are repaired by constraining every layer of one container against every layer of the other. Repair trials `right`, `left`, `down`, then `up`, discards a direction that cycles, and keeps the first cycle-free direction that separates the two boxes. Each repair is a layer-decision row.
- `CONTAINER_ORDERING`: side-container ids of A and B match. Ordering happens inside those containers. When the two sides share leaf containers, apply constrains each shared container's own leaves with that container's port polarity, so one glyph's RIGHT port and another's LEFT port are not forced into a single whole-group split.

From `CONTAINER_BOUNDS`, optional apply trials the proposed polarity against live sibling boxes and rolls the layer constraints back. A chosen direction that adds a sibling overlap, or increases the overlap count, is refused. Optional ordering with no leaf overlap applies only when the trial reduces those overlaps. `LAYERS` and `LAYER_ORDERING` skip optional apply only for no leaf overlap. Closed directed polarities still apply.

## After placement → `LayoutData`

[`rhd-to-layout-data.ts`](helpers/rhd-to-layout-data.ts) reads the placed ranks (`Layer.position` per leaf on H and V) plus the compound tree and emits `@kite9/model` `LayoutData`:

- Grid size from max leaf ranks
- Element placements (cols/rows spanned by each connected rectangular)
- Debug: ordered/unordered layers, NGA before/after placement logs, layer decisions, container boxes

That `LayoutData` is what paint and routing consume (`layout()` in `src/layout.ts` is `rhdToLayoutData(layoutRhd(diagram))`).
