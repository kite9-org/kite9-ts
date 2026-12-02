# RHD grouping

Grouping turns leaf diagram elements into a binary tree of **compound groups**. That hierarchy is what later RHD phases (layout / placement) walk when deciding how to place neighbours relative to each other.

Entry point: `GroupingStrategy.group()` → `GroupResult` (live groups, container state, link managers). The production strategy is `GeneratorBasedGroupingStrategyImpl`.

## Package map

| Path | Role |
|------|------|
| [`basic/`](basic/) | Core merge loop, `Group` / `LeafGroup` / `CompoundGroup`, `MergeOption`, `BasicMergeState` |
| [`directed/`](directed/) | Axis-aware grouping: `MergePlane`, `DirectedGroupAxis`, `DirectedLinkManager`, rule-based strategy |
| [`generators/`](generators/README.md) | Propose merge candidates from a seed group |
| [`rules/`](rules/README.md) | Score / accept / reject those candidates (priority) |

```text
AbstractGroupingStrategy          (merge loop, containers)
  └─ AbstractRuleBasedGroupingStrategy   (priority constants, canGroupsMerge → rules)
       └─ AxisHandlingGroupingStrategy   (X/Y-first compounds, layout on creation)
            └─ GeneratorBasedGroupingStrategyImpl  (wires generators + rules)
```

## How a merge works

1. **Init** — leaves are mapped into containers; bottom-level mergeable containers become *live* and their contents enter the live-group set.
2. **Propose** — for each live group, each registered **generator** offers `MergeOption`s (pairwise A+B, optionally with an `alignedGroup` hub).
3. **Score** — `canGroupsMerge` runs **rules** in order; first non-`UNDECIDED` priority wins (lower is better). Illegal / incompatible options are dropped.
4. **Apply** — best option becomes a `CompoundGroup`; A and B leave the live set; links and container mappings update.
5. **Containers** — when a live container’s contents are fully merged it is *completed*, groups promote to the parent, and the parent may become live.

Repeat until one compound (or a finished container hierarchy) remains.

Generators cast a wide net; rules are the gate. Details:

- [generators/README.md](generators/README.md) — each generator type, layout directions, mermaid
- [rules/README.md](rules/README.md) — priority scale, rule order, buddy vs neighbour checks

## MergePlane (axis state)

Each group carries a `DirectedGroupAxis` with a `MergePlane`:

| Plane | Meaning |
|-------|---------|
| `UNKNOWN` | No committed axis yet (undirected / free) |
| `X_FIRST_MERGE` | Owns horizontal completion (LEFT/RIGHT axis work) |
| `Y_FIRST_MERGE` | Owns vertical completion (UP/DOWN axis work) |

Compatible merges stay in the same plane (or absorb `UNKNOWN`). X_FIRST and Y_FIRST never merge with each other until each side is finished and they combine at a higher undirected level.

**Mental model:** for **Y-first**, axis generators/rules build columns via U/D; perpendicular ones group those columns via L/R. For **X-first**, swap axes. (Same note lives under generators/rules READMEs.)

## Live containers

Container merging is bottom-up:

- A container is *mergeable* only when it has no incomplete child containers.
- `startContainerMerge` makes it *live* and puts its contents into the merge queue.
- When contents are fully merged, `completeContainer` removes it from live, promotes groups to the parent, and may start the parent.

So a container is live only while children are done and its own contents are still merging — not before, not after. In-container undirected generators often wait on live state; axis/perp directed merges can span containers. See generators README **Live containers**.

## Compound layout

When a compound is created, `identifyGroupDirection` may set layout at `LayoutSetPoint.ON_CREATION` (first matching row wins; later rows only apply if layout is still unset). Placement may later refine polarity via `PLACEMENT_APPROACH`.

| Condition | Description | Layout set | `aligned` |
|-----------|-------------|------------|-----------|
| Directed A↔B link | Internal directed link(s) between the merged sides | L / R / U / D from that link | `true` |
| Buddy `alignedDirection` | Pair sharing a hub; A↔B axis is perpendicular to the hub side | L/R hub → `VERTICAL`; U/D hub → `HORIZONTAL` | `false` |
| `MergePlane` X_FIRST / Y_FIRST | Axis ownership with no link or buddy evidence yet | `HORIZONTAL` / `VERTICAL` | `true` |
| Live container layout | Shared live container has a layout; only if still unset | Container axis (`HORIZONTAL` / `VERTICAL`) | `true` |
| Undirected / `UNKNOWN` | No directed link, no buddy side, no plane/container axis | `null` (four-way) | `false` (default) |
| X_FIRST + Y_FIRST recombine | Same contents finished on both axes; `checkForCompleteAxisMerges` folds the X-axis and Y-axis compounds back together | `null` | `false` |

## Key types (quick index)

| Type | Where | Notes |
|------|-------|-------|
| `Group` / `LeafGroup` / `CompoundGroup` | `basic/group/` | Binary tree nodes; compounds hold `a`, `b`, optional internal links |
| `MergeOption` | `basic/merge/` | Candidate pair + priority + optional aligned hub/side |
| `BasicMergeState` | `basic/merge/` | Live groups, option queue, container maps |
| `DirectedMergeState` / `GeneratorMergeState` | `directed/merge/`, `generators/merge/` | Axis helpers; holds generator + rule lists |
| `DirectedLinkManager` | `directed/group/` | Direction / nearest-neighbour / single-merge masks |
| `ContainerMergeType` | `directed/` | Priority adjustment for in-container vs spanning merges |
| `PriorityRule` | `directed/PriorityRule.ts` | Interface; implementations in `rules/` |

## Related

Layout / placement of the finished group tree: [`../layout/README.md`](../layout/README.md).
