# RHD grouping

Grouping turns leaf diagram elements into a binary tree of **compound groups**. That hierarchy is what later RHD phases (layout / placement) walk when deciding how to place neighbours relative to each other.

Entry point: `GroupingStrategy.group()` → `GroupResult` (live groups). Merge-state stack: `BasicMergeState` → `DirectedMergeState` → `GeneratorMergeState`. The production strategy is `GeneratorGroupingStrategyImpl`.

## Package dependency order

Layers are strictly one-way:

```
generator  →  directed  →  basic
```

- **`basic/`** — axis-agnostic groups, merge options, and the base strategy/merge-state. Must not import `directed/` or `generator/`.
- **`directed/`** — MergePlane, directed groups/axes, scorers, and axis-aware strategy. May import `basic/`; must not import `generator/`.
- **`generator/`** — merge generators and the production strategy. May import `directed/` and `basic/`; nothing imports back into it from those layers.

Do not introduce reverse or skip-layer imports (e.g. `basic` → `directed`, `directed` → `generator`). Shared types that both layers need belong in the lower layer.

## How a merge works

1. **Init** — leaves are mapped into containers; bottom-level mergeable containers become *live* and their contents enter the live-group set.
2. **Propose** — for each live group, each registered **generator** offers pairwise `DirectedMergeOption`s.
3. **Score** — plane precheck then **scorers** (`score(mo, ms)`, filter-in only) in ascending floor order; the **minimum** finite priority wins (lower is better), with short-circuit when later floors cannot beat the best. Illegal / incompatible options are dropped.
4. **Apply** — best option becomes a `CompoundGroup`; A and B leave the live set; links and container mappings update.
5. **Containers** — when a live container’s contents are fully merged it is *completed*, groups promote to the parent, and the parent may become live. Completion is a lifecycle side-effect, not a scored option.

Repeat until one compound (or a finished container hierarchy) remains.

Merges follow four purposes:

1. **LAYERS** — compounds that fuse a diagram layer: along-axis directed merges, same-side neighbour fusion along the construction axis, empty-middle opposite-side spans, and opposite single-leaver sides. A layer-rung merge that cannot fuse is `LAYER_ORDERING`.
2. **LAYER_ORDERING** — construction-axis same-side stacks and cross-axis directed merges. Perpendicular merges score when either group is in a live container.
3. **CONTAINER_BOUNDS** — axis-side and perpendicular-side merges whose two ends belong to different containers. These set the container extents: construction-axis sides on the plane’s construction axis, perpendicular sides on the ordering axis.
4. **CONTAINER_ORDERING** — remaining merges inside a shared live container: undirected links, body and contents, and side joins whose two ends share a container.

`CONTAINER_BOUNDS` and `CONTAINER_ORDERING` score only when `getCommonLiveContainers(a, b, mp)` is non-empty. Axis-side and perpendicular-side generators are shared; `identifyCombinedGroupLayout` writes `CONTAINER_BOUNDS` only when the ends sit in different containers, otherwise `CONTAINER_ORDERING`.

Generators cast a wide net; scorers are the gate. Details:

- [generator/README.md](generator/README.md) — each generator type, layout directions, mermaid
- [directed/merge/priorities.ts](directed/merge/priorities.ts) — merge priority bases + names (canonical)
- [directed/rules/README.md](directed/rules/README.md) — scorers and live-container gates

## MergePlane (axis state)

Directed leaf/compound groups carry a `DirectedGroupAxis` with a `MergePlane` (MergePlane-only; dual parents and `live` live on `Group`):

| Plane | Meaning |
|-------|---------|
| `UNDIRECTED` | No committed axis yet (undirected / free) |
| `X_FIRST_MERGE` | Owns horizontal completion (LEFT/RIGHT axis work) |
| `Y_FIRST_MERGE` | Owns vertical completion (UP/DOWN axis work) |

Compatible merges stay in the same plane (or absorb `UNDIRECTED`). X_FIRST and Y_FIRST never merge with each other until each side is finished and they combine at a higher undirected level.

**Mental model:** for **Y-first**, LAYERS builds columns via U/D and fuses same-side up/down ports; LAYER_ORDERING groups those columns with ordering-axis stacks and cross-axis L/R links. For **X-first**, swap axes.

## Live containers

Per-plane container lifecycle (`startContainerMerge` / `completeContainer` / promote) is owned by `AbstractDirectedGroupingStrategy`, not `basic`.

Container merging is bottom-up:

- A container is *mergeable* only when it has no incomplete child containers.
- `startContainerMerge(c, mp)` makes that plane *live* and puts that plane’s CSI contents into the merge queue.
- When that plane’s contents are fully merged, `completeContainer(c, mp)` removes it from live on `mp`, promotes those groups to the parent’s CSI for `mp`, and may start the parent on `mp`. Planes promote independently.

So a container is live only while children are done and its own contents are still merging — not before, not after. Stage-3 generators wait on a shared live container; stage-2 perpendicular merges need either group in a live container. Along-axis directed merges can span containers. A container is live on `mp` only via `isContainerLive(c, mp)`. See generator README **Live containers**.

CSI role buckets (compass side and `"body"`) stay in sync as groups enter, merge, change plane, and promote. A group with several roles is listed in each matching bucket. Same-side and sides generators read those buckets. Orientation `total` / `count` remain for logs.

## Compound layout

When a compound is created, `identifyCombinedGroupLayout` (in [`directed/`](directed/README.md)) sets layout and `LayoutPurpose` from the four grouping purposes and the merge plane. Purpose `LAYERS` means the compound fuses a layer. Orientation model: [`basic/group/README.md`](basic/group/README.md).

## Related

- [`directed/README.md`](directed/README.md) — MergePlane, directed groups, layout purpose
- Layout / placement of the finished group tree: [`../layout/README.md`](../layout/README.md)
