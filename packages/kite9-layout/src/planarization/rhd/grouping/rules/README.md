# Priority rules

Generators propose `MergeOption`s; **rules** decide whether a proposed pair is allowed and what priority it gets. `AbstractRuleBasedGroupingStrategy.canGroupsMerge` walks the rule list in order and returns the first non-`UNDECIDED` result (lower number = preferred).

Rules do **not** invent candidates — see [`../generators/README.md`](../generators/README.md).

## Priority scale

From `AbstractRuleBasedGroupingStrategy` (plus optional `ContainerMergeType.priorityAdjustment`):

| Constant | Value | Typical rule |
|----------|------:|--------------|
| `AXIS_SINGLE_NEIGHBOUR` | 0 | `NeighbourDirectedPriorityRule(axis=true)` — mutual single |
| `AXIS_ALIGNED` | 1 | `AlignedDirectedPriorityRule(axis=true)` — perfect buddy |
| `AXIS_MULTI_NEIGHBOUR` | 2 | `NeighbourDirectedPriorityRule(axis=true)` — directed, not single |
| `PERP_NEIGHBOUR` | 3 | `NeighbourDirectedPriorityRule(axis=false)` |
| `PERP_ALIGNED` | 4 | `AlignedDirectedPriorityRule(axis=false)` — perfect buddy only |
| `AXIS_ALIGNED_UNSURE` | 5 | `AlignedDirectedPriorityRule(axis=true)` — half buddy |
| `UNDIRECTED_LINKED` | 6 | `UndirectedPriorityRule` — undirected A↔B link |
| `UNDIRECTED_ALIGNED` | 7 | `UndirectedPriorityRule` — buddy via hub, no A↔B link |
| `UNCONNECTED_NEIGHBOUR` | 8 | `UndirectedPriorityRule` — no link, no hub |

`PriorityRule.UNDECIDED` (`-1`) = “not my concern, try next rule”.
`INVALID_MERGE` / `ILLEGAL_PRIORITY` from the strategy reject the option.

## Registration order

In `GeneratorBasedGroupingStrategyImpl.setupMergeState` (order is significant):

1. `NeighbourDirectedPriorityRule(true)` — axis directed neighbours  
2. `AlignedDirectedPriorityRule(true)` — axis buddies  
3. `UndirectedPriorityRule` — undirected / unconnected  
4. `NeighbourDirectedPriorityRule(false)` — perpendicular directed neighbours  
5. `AlignedDirectedPriorityRule(false)` — perpendicular buddies  

Axis rules run first so in-axis work beats perpendicular and undirected when both could apply. The `axis` flag also changes link masks (`inContainer` inverted for axis vs perp neighbour checks).

## Summary

| Rule | `axis` | Handles | Returns |
|------|--------|---------|---------|
| `NeighbourDirectedPriorityRule` | `true` | Directed A↔B along axis; skips aligned options | 0 single, 2 multi, else `UNDECIDED` / invalid |
| `AlignedDirectedPriorityRule` | `true` | Buddy merges (`alignedGroup` set) on axis hub side | 1 perfect, 5 half, else `UNDECIDED` |
| `UndirectedPriorityRule` | n/a | When ≥1 side has no directed leavers in a live container | 6 / 7 / 8 |
| `NeighbourDirectedPriorityRule` | `false` | Directed A↔B perpendicular to axis | 3 |
| `AlignedDirectedPriorityRule` | `false` | Buddy merges on perpendicular hub side | 4 perfect only |

---

## NeighbourDirectedPriorityRule

Scores **directed** pairwise merges (no `alignedGroup`). Requires a directed link A→B where each side lists the other under the nearest-neighbour mask for that direction.

```mermaid
flowchart LR
  A -- RIGHT --> B
  B -- LEFT --> A
```

- **`axis=true`**: on `X_FIRST`, ignores U/D links (`UNDECIDED` so perp can claim them); on `Y_FIRST`, ignores L/R. Mutual single → priority **0**; otherwise a “compatible subgroup” check (no conflicting perpendicular neighbours) → **2**.
- **`axis=false`**: same directed mutual check for perpendicular directions → priority **3**.

If A and B point at each other in the mask but are not a compatible single/subgroup → `INVALID_MERGE`.

---

## AlignedDirectedPriorityRule

Scores **buddy** merges only (`alignedGroup != null`). Both buddies must share the same nearest-neighbour set toward the hub on `alignedSide`, share a live container, and (for axis) the container layout must allow that side.

```mermaid
flowchart LR
  H -->|RIGHT| G1
  H -->|RIGHT| G2
  subgraph buddies["A↔B layout"]
    direction TB
    G1
    G2
  end
```

Geometry (same as generators README):

| Plane + rule | Hub `alignedSide` | Buddy layout |
|--------------|-------------------|--------------|
| Y_FIRST + axis, or X_FIRST + perp | U / D | horizontal (L/R) |
| X_FIRST + axis, or Y_FIRST + perp | L / R | vertical (U/D) |
| `UNKNOWN` | either | either branch |

Buddy quality via perpendicular nearest-neighbour checks:

| `BuddyType` | Meaning | Axis priority | Perp priority |
|-------------|---------|---------------|---------------|
| Perfect | Buddies are NN of each other, or cannot connect on that perp side | **1** | **4** |
| Half | Partial / asymmetric perp neighbourhood | **5** | `UNDECIDED` |
| No | Conflicting perp neighbours | `UNDECIDED` | `UNDECIDED` |

---

## UndirectedPriorityRule

Applies when **at least one** of A or B has no directed nearest-neighbour leavers into groups that sit only in live containers. If both still have such directed leavers → `UNDECIDED` (directed rules should finish first).

```mermaid
flowchart LR
  subgraph container["live container"]
    direction LR
    A --- B
  end
```

| Situation | Priority |
|-----------|----------|
| Undirected (or any) link A↔B | **6** `UNDIRECTED_LINKED` |
| No A↔B link, but `alignedGroup` set | **7** `UNDIRECTED_ALIGNED` |
| No link, no hub (ordinal / unconnected) | **8** `UNCONNECTED_NEIGHBOUR` |

---

## Notes

**Rules vs generators**

Generators cast a wide net; rules are the gate. A generator may propose an option that every rule leaves `UNDECIDED` — that becomes `ILLEGAL_PRIORITY` and is dropped.

**Axis vs perpendicular**

Same mental model as generators: for **Y-first**, axis = U/D (columns), perpendicular = L/R (group columns); for **X-first**, swap. The `axis` constructor flag selects which band of that model the rule scores.

**Live containers**

Buddy rules require A and B to share a **live** container. Undirected directed-leaver checks only count neighbours whose containers are all live. See generators README for the bottom-up live / complete lifecycle.
