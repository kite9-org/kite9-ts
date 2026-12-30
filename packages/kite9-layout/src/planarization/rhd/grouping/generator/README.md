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
| `AxisContainerNeighbourMergeGenerator` | `AxisContainerNeighbour` | `AXIS_CONTAINER_NEIGHBOUR` | Same-side neighbours along the construction axis on a live container | L, R, U, D | U, D | L, R |
| `AxisContainerOppositeSidesMergeGenerator` | `AxisContainerOppositeSides` | `AXIS_CONTAINER_OPPOSITE_SIDES` | Opposite construction-axis sides with an empty body | via `identifyCombinedGroupLayout` | same | same |
| `AxisNeighbourMergeGenerator` | `AxisNeighbour` | `AXIS_MULTI_NEIGHBOUR` | Directed nearest-neighbours when no mutual single exists | L, R, U, D | L, R | U, D |
| `ContainerDirectedMergeGenerator` | `ContainerDirected` | `CONTAINER_SIDE_PERFECT` | Same construction-axis side on a live container; scorer may demote to `CONTAINER_SIDE_PERP_LINKS` | L, R, U, D | L, R | U, D |
| `PerpendicularDirectedMergeGenerator` | `PerpendicularNeighbour` | `PERP_LINKED` | Cross-axis directed nearest-neighbours when either group is in a live container | U, D & L, R | U, D | L, R |
| `ContainerUndirectedLinkedMergeGenerator` | `ContainerUndirected` | `CONTAINER_UNDIRECTED` | Undirected links that share a live container | L, R, U, D | n/a¹ | n/a¹ |
| `ContainerContentsMergeGenerator` | `ContainerContents` | `CONTAINER_NEIGHBOUR` | Ordered body / unlinked body-only contents on a live container | via container layout | same | same |
| `ContainerUndirectedNeighbourMergeGenerator` | `ContainerNeighbour` | `CONTAINER_NEIGHBOUR` | Residual ordinal-adjacent body/contents pairs | L, R, U, D | L, R | U, D |
| `ContainerSidesMergeGenerator` | `ContainerAxisSides` | `CONTAINER_AXIS_SIDE` | One construction-axis side joined to its content | via `identifyCombinedGroupLayout` | same | same |
| `ContainerOtherSidesMergeGenerator` | `ContainerPerpSide` | `CONTAINER_PERP_SIDE` | Perpendicular sides joined to each other or to the axis group | via `identifyCombinedGroupLayout` | same | same |
| `AxisCombineMergeGenerator` | `AxisCombine` | `AXIS_COMBINE` | Same-leaf X∪Y NON-LAYOUT when both twins finished directed work, after the demoted construction-axis same-side rung | n/a | twin | twin |

¹ Generator still iterates; merges into an already-directed plane are usually rejected by `canGroupsMerge` / `getMergePlane` unless the partner is compatible. Resulting plane for two `UNDIRECTED` groups with no directed A↔B link is `UNDIRECTED` unless the container role pair commits an axis.

Registration order in `setupMergeState`: AxisSingle → AxisContainerNeighbour → AxisContainerOppositeSides → AxisNeighbour → PerpendicularDirected → ContainerDirected → ContainerUndirectedLinked → ContainerContents → ContainerNeighbour → ContainerAxisSides → ContainerPerpSide → AxisCombine.

### Notes

**Axis vs live-container (quick mental model)**

For **Y-first** (axis = vertical): LAYERS builds columns via U/D singles, then fuses same-side left/right ports, then spans empty opposite sides; LAYER_ORDERING groups those columns via construction-axis same-side stacks and cross-axis L/R directed links; remaining live-container work continues with undirected links, then contents, then axis sides, then the perpendicular sides.
For **X-first**, swap axes.

**Live containers**

Each container is in **`UNDIRECTED` mode** (one CSI) or **`XY` mode** (X + Y CSIs) — never both. Init live-starts undirected only; the first directed registration calls `switchContainerMode(c, XY)`, dual-listing undirected peers onto X and Y. Collapse back with `switchContainerMode(c, UNDIRECTED)` when directed work finishes.

A plane is *mergeable* when its CSI has no incomplete child containers. `startContainerMerge(c, mp)` makes that plane live. When a plane completes, `completeContainer` promotes that plane’s groups to the parent (parent switches mode if needed). X and Y finish independently while mode stays XY. Completion is a lifecycle side-effect.

- Stage-3 generators walk the **active** plane CSI and require `getCommonLiveContainers`. `PerpendicularDirectedMergeGenerator` proposes when either group is in a live container.
- Along-axis generators can span containers and are not gated the same way — they propose directed merges as soon as the groups are live. Construction-axis neighbour and opposite-side generators wait for a live container.

---

## AxisSingle — mutual single directed merge

Highest-priority axis merges. Via `getSingleDirectedMergeOption`: A has exactly one directed partner in direction *d*, and that partner has exactly one reverse partner which is A.

| undirected | x-axis | y-axis |
|------------|--------|--------|
| L, R, U, D | L, R | U, D |

---

## AxisContainerNeighbour — construction-axis same-side neighbours

Reads CSI side buckets on a live container, limited to the sides that sit along the plane’s construction axis. Ordered peers: sort by `order`, propose adjacent pairs. Unordered same-side peers: propose every pair. Layout is the construction axis so the pair shares one layer. Floor `AXIS_CONTAINER_NEIGHBOUR`.

| undirected | x-axis | y-axis |
|------------|--------|--------|
| L, R, U, D | U, D | L, R |

---

## AxisContainerOppositeSides — empty-middle opposite sides

Proposes opposite construction-axis side pairs when the body is empty and each side has one layer-capable group. Floor `AXIS_CONTAINER_OPPOSITE_SIDES`. Layout is `identifyCombinedGroupLayout` after the merge.

---

## AxisNeighbour — directed nearest neighbours (non-single)

Same directions as AxisSingle, but only when `getSingleDirectedMergeOption` is null. Still a **pairwise** merge. Floor `AXIS_MULTI_NEIGHBOUR`.

| undirected | x-axis | y-axis |
|------------|--------|--------|
| L, R, U, D | L, R | U, D |

---

## ContainerDirected — construction-axis same-side ports

Reads CSI side buckets on a live container, limited to the plane’s construction-axis sides. Ordered peers: sort by `order`, propose adjacent pairs. Unordered same-side peers: propose every pair. Layout stacks along the side on the plane’s ordering axis. Floor `CONTAINER_SIDE_PERFECT`. Scoring stays on that rung unless a live group outside the pair still has a cross-axis directed link on a shared container, in which case the score is `CONTAINER_SIDE_PERP_LINKS`.

| undirected | x-axis | y-axis |
|------------|--------|--------|
| L, R, U, D | L, R | U, D |

---

## PerpendicularDirected — cross-axis nearest neighbours

For `X_FIRST`: nearest U/D neighbours. For `Y_FIRST`: nearest L/R neighbours. Scores as `PERP_LINKED` when either group is in a live container and the directed link is a mutual single or a compatible multi.

---

## ContainerUndirectedLinked — undirected links

Mask: undirected, in-container, no direction. Gated on a shared live container. Floor `CONTAINER_UNDIRECTED`.

---

## ContainerContents / ContainerUndirectedNeighbour — body and residual contents

Ordered `"body"` chains and unlinked body-only contents. Residual ordinal pairs only while both groups are body-only. Floor `CONTAINER_NEIGHBOUR`.

---

## ContainerAxisSides — axis side to content

Proposes construction-axis side-to-content pairs from role sets. Floor `CONTAINER_AXIS_SIDE`. On X-first a left or right side joins body/content; on Y-first an up or down side joins body/content. Scoring withholds while either group still has a same-side partner on a live container the pair shares, or on another live container whose side still has an outgoing directed axis link. Layout is `identifyCombinedGroupLayout` after the merge.

---

## ContainerPerpSide — perpendicular sides

Proposes pairs where at least one group carries a perpendicular side. Floor `CONTAINER_PERP_SIDE`. These wait until axis-side options are gone, and scoring withholds while either group still has a same-side partner on a live container the pair shares, or on another live container whose side still has an outgoing directed axis link. Layout is `identifyCombinedGroupLayout` after the merge.
