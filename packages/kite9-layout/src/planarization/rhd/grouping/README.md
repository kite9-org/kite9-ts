# RHD grouping

Grouping turns leaf diagram elements into a binary tree of **compound groups**. That hierarchy is what later RHD phases (layout / placement) walk when deciding how to place neighbours relative to each other.

Entry point: `GroupingStrategy.group()` → `GroupResult` (live groups, container state, link managers). The production strategy is `GeneratorBasedGroupingStrategyImpl`.

## How a merge works

1. **Init** — leaves are mapped into containers; bottom-level mergeable containers become *live* and their contents enter the live-group set.
2. **Propose** — for each live group, each registered **generator** offers `MergeOption`s (pairwise A+B, optionally with an `alignedGroup` hub).
3. **Score** — `canGroupsMerge` runs **scorers** (filter-in only) in ascending floor order; the **minimum** finite priority wins (lower is better), with short-circuit when later floors cannot beat the best. Illegal / incompatible options are dropped.
4. **Apply** — best option becomes a `CompoundGroup`; A and B leave the live set; links and container mappings update.
5. **Containers** — when a live container’s contents are fully merged it is *completed*, groups promote to the parent, and the parent may become live.

Repeat until one compound (or a finished container hierarchy) remains.

Generators cast a wide net; scorers are the gate. Details:

- [generators/README.md](generators/README.md) — each generator type, layout directions, mermaid
- [rules/README.md](rules/README.md) — priority scale, scorer floors, buddy vs neighbour checks

## MergePlane (axis state)

Each group carries a `DirectedGroupAxis` with a `MergePlane`:

| Plane | Meaning |
|-------|---------|
| `UNKNOWN` | No committed axis yet (undirected / free) |
| `X_FIRST_MERGE` | Owns horizontal completion (LEFT/RIGHT axis work) |
| `Y_FIRST_MERGE` | Owns vertical completion (UP/DOWN axis work) |

Compatible merges stay in the same plane (or absorb `UNKNOWN`). X_FIRST and Y_FIRST never merge with each other until each side is finished and they combine at a higher undirected level.

**Mental model:** for **Y-first**, axis generators/scorers build columns via U/D; perpendicular ones group those columns via L/R. For **X-first**, swap axes. (Same note lives under generators/rules READMEs.)

## Live containers

Container merging is bottom-up:

- A container is *mergeable* only when it has no incomplete child containers.
- `startContainerMerge` makes it *live* and puts its contents into the merge queue.
- When contents are fully merged, `completeContainer` removes it from live, promotes groups to the parent, and may start the parent.

So a container is live only while children are done and its own contents are still merging — not before, not after. In-container undirected generators often wait on live state; axis/perp directed merges can span containers. See generators README **Live containers**.

## Compound layout

When a compound is created, `identifyGroupDirection` (in [`directed/`](directed/README.md)) sets layout / `aligned` from **`containerOrientations[]`** — see that README’s set-points section. Orientation model: [`basic/group/README.md`](basic/group/README.md).

## Related

- [`directed/README.md`](directed/README.md) — MergePlane, directed groups, layout set-points
- Layout / placement of the finished group tree: [`../layout/README.md`](../layout/README.md)
