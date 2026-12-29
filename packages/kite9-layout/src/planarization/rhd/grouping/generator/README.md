# Merge generators

Generators propose `DirectedMergeOption`s for `GeneratorGroupingStrategyImpl`.
**Floor** below is each generator’s `getMyBestPriority` (queue pruning). Scoring lives in the directed package: [`directed/rules/README.md`](../directed/rules/README.md). All base values/names: [`priorities.ts`](../directed/merge/priorities.ts).

**MergePlane of the poll group** decides which options fire:

| Plane | Meaning |
|-------|---------|
| `UNDIRECTED` | undirected — no committed axis yet |
| `X_FIRST_MERGE` | x-axis — owns horizontal (LEFT/RIGHT) completion |
| `Y_FIRST_MERGE` | y-axis — owns vertical (UP/DOWN) completion |

The three layout columns list how **A is placed relative to B** in the resultant compound for each plane (not the MergePlane / axis-ownership of the compound). `n/a` means the generator does not produce options in that plane.

## Summary

| Generator | Code | Floor | What it merges | undirected | x-axis | y-axis |
|-----------|------|-------|----------------|------------|--------|--------|
| `AxisSingleMergeGenerator` | `AxisSingle` | `AXIS_SINGLE_NEIGHBOUR` | Mutual single directed partner in one direction (can span containers) | L, R, U, D | L, R | U, D |
| `AxisNeighbourMergeGenerator` | `AxisNeighbour` | `AXIS_MULTI_NEIGHBOUR` | Directed nearest-neighbours when no mutual single exists | L, R, U, D | L, R | U, D |
| `ContainerDirectedMergeGenerator` | `ContainerDirected` | `CONTAINER_SAME_SIDE` | Same-side ports on a live container | L, R, U, D | L, R, U, D | L, R, U, D |
| `PerpendicularDirectedMergeGenerator` | `PerpendicularNeighbour` | `PERP_LINKED` | Cross-axis directed nearest-neighbours when either group is in a live container | U, D & L, R | U, D | L, R |
| `ContainerUndirectedLinkedMergeGenerator` | `ContainerUndirected` | `CONTAINER_UNDIRECTED` | Undirected links that share a live container | L, R, U, D | n/a¹ | n/a¹ |
| `ContainerContentsMergeGenerator` | `ContainerContents` | `CONTAINER_CONTENTS` | Ordered body / unlinked body and null contents on a live container | via container layout | same | same |
| `ContainerUndirectedNeighbourMergeGenerator` | `ContainerNeighbour` | `CONTAINER_CONTENTS` | Residual ordinal-adjacent body/contents pairs | L, R, U, D | L, R | U, D |
| `ContainerSidesMergeGenerator` | `ContainerSides` | `CONTAINER_SIDES` | Side↔body, side↔null, opposite, L-shape, mixed↔side | via `identifyCombinedGroupLayout` | same | same |
| `AxisCombineMergeGenerator` | `AxisCombine` | `AXIS_COMBINE` | Same-leaf X∪Y NON-LAYOUT when both twins finished directed work | n/a | twin | twin |

¹ Generator still iterates; merges into an already-directed plane are usually rejected by `canGroupsMerge` / `getMergePlane` unless the partner is compatible. Resulting plane for two `UNDIRECTED` groups with no directed A↔B link is `UNDIRECTED` unless the container role pair commits an axis.

Registration order in `setupMergeState`: AxisSingle → AxisNeighbour → PerpendicularDirected → ContainerDirected → ContainerUndirectedLinked → ContainerContents → ContainerNeighbour → ContainerSides → AxisCombine.

### Notes

**Axis vs live-container (quick mental model)**

For **Y-first** (axis = vertical): stage 1 builds columns via U/D; stage 2 groups those columns via cross-axis L/R directed links; stage 3 continues with same-side stacks, then undirected links.
For **X-first**, swap axes.

**Live containers**

Each container is in **`UNDIRECTED` mode** (one CSI) or **`XY` mode** (X + Y CSIs) — never both. Init live-starts undirected only; the first directed registration calls `switchContainerMode(c, XY)`, dual-listing undirected peers onto X and Y. Collapse back with `switchContainerMode(c, UNDIRECTED)` when directed work finishes.

A plane is *mergeable* when its CSI has no incomplete child containers. `startContainerMerge(c, mp)` makes that plane live. When a plane completes, `completeContainer` promotes that plane’s groups to the parent (parent switches mode if needed). X and Y finish independently while mode stays XY. Completion is a lifecycle side-effect.

- Stage-3 generators walk the **active** plane CSI and require `getCommonLiveContainers`. `PerpendicularDirectedMergeGenerator` is stage 2 and proposes when either group is in a live container.
- Along-axis generators can span containers and are not gated the same way — they propose directed merges as soon as the groups are live.

---

## AxisSingle — mutual single directed merge

Highest-priority axis merges. Via `getSingleDirectedMergeOption`: A has exactly one directed partner in direction *d*, and that partner has exactly one reverse partner which is A.

| undirected | x-axis | y-axis |
|------------|--------|--------|
| L, R, U, D | L, R | U, D |

---

## AxisNeighbour — directed nearest neighbours (non-single)

Same directions as AxisSingle, but only when `getSingleDirectedMergeOption` is null. Still a **pairwise** merge. Floor `AXIS_MULTI_NEIGHBOUR`.

| undirected | x-axis | y-axis |
|------------|--------|--------|
| L, R, U, D | L, R | U, D |

---

## ContainerDirected — same-side ports

Reads CSI side buckets on a live container. Ordered peers: sort by `order`, propose adjacent pairs. Unordered same-side peers: propose every pair. Layout stacks perpendicular to the shared side. Floor `CONTAINER_SAME_SIDE`. All compass sides are proposed so leftover ports from the other plane can still stack and the live container can complete.

| undirected | x-axis | y-axis |
|------------|--------|--------|
| L, R, U, D | L, R, U, D | L, R, U, D |

---

## PerpendicularDirected — cross-axis nearest neighbours

Stage 2. For `X_FIRST`: nearest U/D neighbours. For `Y_FIRST`: nearest L/R neighbours. Scores as `PERP_LINKED` when either group is in a live container and the directed link is a mutual single or a compatible multi.

---

## ContainerUndirectedLinked — undirected links

Mask: undirected, in-container, no direction. Gated on a shared live container. Floor `CONTAINER_UNDIRECTED`.

---

## ContainerContents / ContainerUndirectedNeighbour — body and residual contents

Ordered `"body"` chains and unlinked body/null contents. Residual ordinal pairs only while both groups are body/contents. Floor `CONTAINER_CONTENTS`.

---

## ContainerSides — body with sides

Proposes side assembly pairs from CSI buckets. Floor `CONTAINER_SIDES`. Layout is `identifyCombinedGroupLayout` after the merge.
