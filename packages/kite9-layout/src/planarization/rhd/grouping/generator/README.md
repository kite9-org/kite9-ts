# Merge generators

Generators propose `DirectedMergeOption`s for `GeneratorGroupingStrategyImpl`.
**Prio** below is each generator’s floor (`getMyBestPriority`) used for queue pruning — final score comes from rules (often higher, e.g. AxisNeighbour → `AXIS_MULTI_NEIGHBOUR` 20). Constants: [`priorities.ts`](../directed/merge/priorities.ts) (lower = preferred).

**MergePlane of the poll group** decides which options fire:

| Plane | Meaning |
|-------|---------|
| `UNDIRECTED` | undirected — no committed axis yet |
| `X_FIRST_MERGE` | x-axis — owns horizontal (LEFT/RIGHT) completion |
| `Y_FIRST_MERGE` | y-axis — owns vertical (UP/DOWN) completion |

The three layout columns list how **A is placed relative to B** in the resultant compound for each plane (not the MergePlane / axis-ownership of the compound). `n/a` means the generator does not produce options in that plane.

Buddy merges are perpendicular to the hub side: L/R `alignedSide` → compound laid out U/D; U/D `alignedSide` → L/R.

## Summary

| Generator | Code | Floor | What it merges | undirected | x-axis | y-axis |
|-----------|------|-------|----------------|------------|--------|--------|
| `AxisSingleMergeGenerator` | `AxisSingle` | 0 | Mutual single directed partner in one direction (can span containers) | L, R, U, D | L, R | U, D |
| `AxisAlignedMergeGenerator` | `InAxisBuddy` | 10 | Buddy pair sharing a common neighbour *along* the axis | L, R, U, D | U, D | L, R |
| `AxisNeighbourMergeGenerator` | `AxisNeighbour` | 0 | Directed nearest-neighbours when no mutual single exists | L, R, U, D | L, R | U, D |
| `ContainerUndirectedLinkedMergeGenerator` | `ContainerUndirected` | 90 | Undirected in-container links | L, R, U, D | n/a¹ | n/a¹ |
| `ContainerUndirectedAlignedMergeGenerator` | `ContainerUndirectedAligned` | 100 | In-container buddy pair sharing an undirected common neighbour | L, R, U, D | n/a¹ | n/a¹ |
| `ContainerDirectedMergeGenerator` | `ContainerDirected` | 0 | Same-kind ordered body / same-side ports in a live container (ordered or unordered) | L, R, U, D | L, R | U, D |
| `ContainerCompletionGenerator` | `ContainerCompletion` | 0 | Both `total===count`: cross-kind side↔body↔null, opposite compass (L↔R, U↔D), **or** adjacent L-shape sides | via `identifyCombinedGroupLayout` | same | same |
| `ContainerUndirectedNeighbourMergeGenerator` | `ContainerNeighbour` | 120 | Ordinal-adjacent live groups (plane-matching; no link required) | L, R, U, D | L, R | U, D |
| `PerpendicularAlignedMergeGenerator` | `ContainerPerpAligned` | 40 | Buddy pair sharing a neighbour *perpendicular* to the axis | n/a | L, R | U, D |
| `PerpendicularDirectedMergeGenerator` | `PerpendicularNeighbour` | 30 | Directed nearest-neighbours perpendicular to the axis | U, D & L, R | U, D | L, R |
| `AxisCombineMergeGenerator` | `AxisCombine` | 80 | Same-leaf X∪Y NON-LAYOUT when both twins finished directed work (`overrideMergePlane` UNDIRECTED → normal merge) | n/a | twin | twin |

¹ Generator still iterates; merges into an already-directed plane are usually rejected by `canGroupsMerge` / `getMergePlane` unless the partner is compatible. Resulting plane for two `UNDIRECTED` groups with no directed A↔B link is `UNDIRECTED` (any layout).

Registration order in `setupMergeState`: AxisSingle → AxisAligned → AxisNeighbour → ContainerUndirectedLinked → ContainerUndirectedAligned → ContainerDirected → ContainerCompletion → ContainerNeighbour → PerpendicularAligned → PerpendicularDirected → AxisCombine.

### Notes

**Axis vs perpendicular (quick mental model)**

For **Y-first** (axis = vertical): axis generators build columns via U/D; perpendicular generators group those columns via L/R.
For **X-first**, swap axes.

**Live containers**

Each container is in **`UNDIRECTED` mode** (one CSI) or **`XY` mode** (X + Y CSIs) — never both. Init live-starts undirected only; the first directed registration calls `switchContainerMode(c, XY)`, dual-listing undirected peers onto X and Y. Collapse back with `switchContainerMode(c, UNDIRECTED)` when directed work finishes.

A plane is *mergeable* when its CSI has no incomplete child containers. `startContainerMerge(c, mp)` makes that plane live. When a plane completes, `completeContainer` promotes that plane’s groups to the parent (parent switches mode if needed). X and Y finish independently while mode stays XY.

- Generators with `liveOnly` (notably `ContainerUndirectedAligned`, via `AbstractWaitingContainerMergeGenerator`) do not enqueue options until the shared container is live; early discoveries go on a wait-list and flush on `containerIsLive`.
- Container directed/neighbour/completion walk the **active** plane CSI only (no undirected∪ into X/Y).
- Axis / perpendicular generators can span containers and are not gated the same way — they propose directed merges as soon as the groups are live.

---

## AxisSingle — mutual single directed merge

Highest-priority axis merges. Via `getSingleDirectedMergeOption`: A has exactly one directed partner in direction *d*, and that partner has exactly one reverse partner which is A. (Not “nearest neighbour” as the concept — uniqueness of the directed pair.)

```mermaid
flowchart LR
  A -- RIGHT --> B
  B -- LEFT --> A
  A ~~~ c1
  c1 ~~~ c2
  c2 ~~~ B
```

`c1`/`c2` are unconnected intervening elements — the merge is about the mutual single directed pair, not about clearing everything between A and B.

| undirected | x-axis | y-axis |
|------------|--------|--------|
| L, R, U, D | L, R | U, D |

---

## AxisAligned — in-axis buddy (common neighbour)

Two live groups that are nearest neighbours of the same hub in the same axis direction; merging them gives that hub a single neighbour to merge with next.

For **X_FIRST**, alignment sides are L/R — buddies sit on that side of the hub and merge **vertically**:

```mermaid
flowchart LR
  H -->|RIGHT| G1
  H -->|RIGHT| G2
  subgraph buddies["merge vertically"]
    direction TB
    G1
    G2
  end
```

For **Y_FIRST**, alignment sides are U/D — buddies sit on that side and merge **horizontally**:

```mermaid
flowchart TB
  H -->|DOWN| G1
  H -->|DOWN| G2
  subgraph buddies["merge horizontally"]
    direction LR
    G1
    G2
  end
```

(`BuddyPerfectScorer` / `BuddyHalfScorer`: L/R `alignedSide` → vertical buddy; U/D → horizontal buddy.)

| undirected | x-axis | y-axis |
|------------|--------|--------|
| L, R, U, D (tries all sides) | U, D | L, R |

`alignedSide` + `buildCompoundAxis` can still force compound **MergePlane** `X_FIRST` (L/R side) or `Y_FIRST` (U/D side) when plane was `UNDIRECTED` — that is axis ownership, separate from A↔B layout above.

---

## AxisNeighbour — directed nearest neighbours (non-single)

Same directions as AxisSingle, but only when `getSingleDirectedMergeOption` is null (no mutual single). Still a **pairwise** merge: one option per nearest neighbour in that direction (`poll` + `g`). Floor 0; typical score is `AXIS_MULTI_NEIGHBOUR` (20) via `DirectedMultiScorer`.

```mermaid
flowchart LR
  A -- RIGHT --> B
```

| undirected | x-axis | y-axis |
|------------|--------|--------|
| L, R, U, D | L, R | U, D |

---

## ContainerUndirectedLinked — undirected in-container links

Mask: undirected, in-container, no direction. Does not branch on `MergePlane`.

```mermaid
flowchart LR
  subgraph container["container"]
    direction LR
    A --- B
  end
```

| undirected | x-axis | y-axis |
|------------|--------|--------|
| L, R, U, D (`UNDIRECTED` compound) | n/a¹ | n/a¹ |

---

## ContainerUndirectedAligned — undirected in-container buddy

`getAlignmentDirections` is `{null}` — common neighbour with no directed side. Live-container only (`liveOnly=true`). Still pairwise: merge G1+G2 that both share undirected links with hub H.

```mermaid
flowchart LR
  H --- G1
  H --- G2
  subgraph buddies["merge G1+G2"]
    direction TB
    G1
    G2
  end
```

| undirected | x-axis | y-axis |
|------------|--------|--------|
| L, R, U, D | n/a¹ | n/a¹ |

---

## ContainerDirected — same-kind ordered body / same-side ports

Uses each group’s `containerOrientations[]` entry for the live container (`orientationFor`). Plane-filters **eligibility**:

| Plane | Body cells | Side ports |
|-------|------------|------------|
| `X_FIRST` | horiz container layout (`LEFT`/`RIGHT`/`HORIZONTAL`) | U/D sides (ordered or unordered) |
| `Y_FIRST` | vert container layout (`UP`/`DOWN`/`VERTICAL`) | L/R sides (ordered or unordered) |

Buckets by side/body. Ordered peers: sort by `order`, propose adjacent pairs (`SameOrientationScorer` enforces `|Δorder| === 1`). Unordered same-side peers (`order == null`, e.g. `-dlN`): propose every pair; scorer returns `AXIS_SINGLE_NEIGHBOUR`. L/R → Y-first compound layout; U/D → X-first. After merge, `mergeOrientations` sets `order = min(...)` and sums `count`. Bucket-complete opposite/cross-kind pairs are `ContainerCompletionGenerator`. Floor `AXIS_SINGLE_NEIGHBOUR`. For `UNDIRECTED`, runs both plane passes.

**A↔B layout** (via `identifyCombinedGroupLayout` / building-bucket): horizontal body or U/D sides → L/R axis; vertical body or L/R sides → U/D axis.

```mermaid
flowchart LR
  subgraph container["container"]
    r1[right]
    left[left]
    r2[right]
  end
  r1 --- r2
```

| undirected | x-axis | y-axis |
|------------|--------|--------|
| L, R, U, D | L, R | U, D |

---

## ContainerCompletion — bucket-complete partners

When both groups have `total === count` on a live container (null undirected is always `1/1`), offers:

1. **Cross-kind** — side ↔ body ↔ null (compound facing becomes `"mixed"`).
2. **Opposite compass** — LEFT↔RIGHT or UP↔DOWN (`FIXED_ON_CREATION` polarity via `identifyCombinedGroupLayout`).

Does not itself set A↔B layout — that is `identifyCombinedGroupLayout` after the merge. Floor `AXIS_SINGLE_NEIGHBOUR`; scored by `ContainerCompletionScorer` (axis 0 / perp 30). For `UNDIRECTED`, runs both plane passes.

---

## ContainerUndirectedNeighbour — ordinal neighbours in a live container

Sorts plane-matching live contents by `groupOrdinal` and offers consecutive pairs (no link required). Rules decide which options survive / how residual they score — the generator does not filter by “no link” or “not ordered same-kind”. For `UNDIRECTED`, runs both an X-first and a Y-first pass (filtering by `mergePlaneMatches`).

```mermaid
flowchart LR
  subgraph container["container"]
    direction LR
    G0
    G1
    G2
  end
```

| undirected | x-axis | y-axis |
|------------|--------|--------|
| L, R, U, D | L, R | U, D |

---

## PerpendicularAligned — perp-axis buddy

Does **not** run for `UNDIRECTED` (`getAlignmentDirections` → empty).
`X_FIRST` buddies on U/D (merge horizontally); `Y_FIRST` buddies on L/R (merge vertically).

```mermaid
flowchart TB
  H -->|DOWN| G1
  H -->|DOWN| G2
  subgraph buddies["X_FIRST: merge horizontally"]
    direction LR
    G1
    G2
  end
```

| undirected | x-axis | y-axis |
|------------|--------|--------|
| n/a | L, R | U, D |

---

## PerpendicularDirected — perp-axis nearest neighbours

For `X_FIRST`: nearest U/D neighbours (group horizontal strips).
For `Y_FIRST`: nearest L/R neighbours (group columns). Can span containers.

```mermaid
flowchart TB
  ColA -- RIGHT --> ColB
```

| undirected | x-axis | y-axis |
|------------|--------|--------|
| U, D and L, R | U, D | L, R |
