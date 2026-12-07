# Priority rules

Generators propose `MergeOption`s; **rules** decide whether a proposed pair is allowed and what priority it gets. `AbstractRuleBasedGroupingStrategy.canGroupsMerge` walks the rule list in order and returns the first non-`UNDECIDED` result (lower number = preferred).

Rules do **not** invent candidates — see [`../generators/README.md`](../generators/README.md).

## Perfect and half buddies

A **buddy merge** joins two groups that share the same nearest neighbours toward a common hub. The groups are placed side by side if the hub is above or below them, or stacked if the hub is to their left or right.

The [buddy-quality check](buddy-quality.ts) looks along the proposed placement: left/right for a side-by-side pair, up/down for a stack. Given a candidate `(A, B)`:

- **Perfect (`PERFECT_BUDDY`)**: A already lists B as a nearest neighbour, or A and B have identical nearest-neighbour sets on at least one side (including when both sets are empty).
- **Half (`HALF_BUDDY`)**: The perfect check fails, but at least one of the two possible orders has no known group between A and B. For example, if C is a nearest neighbour to the right of A and to the left of B, it blocks the A–B order; the B–A order may still be clear.
- **Neither (`NO`)**: The perfect check fails and both orders have a known group between A and B.

Perfect buddies can score in either buddy rule. Half buddies score only in the axis buddy rule, at the lower `AXIS_ALIGNED_UNSURE` priority. Directed pairs of ports on the same container reuse the quality check and must be perfect to receive a port-pair priority.

## Live containers

Grouping works from the innermost containers out. A container becomes **live** when its child containers are complete and the grouping strategy opens it for merges. Once the container itself is complete, it leaves the live set and its groups are promoted to the parent, if there is one.

## Along-axis and cross-axis rules

Groups start with no committed axis (`UNKNOWN`). An undirected link by itself neither picks an axis nor earns an axis priority: a plain undirected merge between two `UNKNOWN` groups stays `UNKNOWN` and uses the container rules.

A directed link can pick the axis for the very first merge between two `UNKNOWN` groups: left/right selects `X_FIRST_MERGE`, and up/down selects `Y_FIRST_MERGE`. A directed buddy merge can also establish the axis from the hub direction. Later merges with a group that already has an axis use that plane when the groups are compatible. This happens group by group, not in a separate phase for the whole diagram.

Once the plane is known, the along-axis rule (`axis=true`) and cross-axis rule (`axis=false`) compare different directions depending on the merge.

When an `X_FIRST_MERGE` group and a `Y_FIRST_MERGE` group contain the same leaves and neither has any directed links left to resolve in its plane, the strategy combines them into a single `UNKNOWN` group. The two groups describe the same contents, so this merge doesn't place them next to each other. It preserves the layout from both axes without committing the new group to either axis for future merges.

## Priority scale

Base priorities from `AbstractRuleBasedGroupingStrategy`. The first rule to return a score determines the base priority; the merge queue compares the **adjusted** scores, with lower numbers first.

| Merge being done | Along-axis rule | Cross-axis rule |
|------------------|-----------------|-----------------|
| Single directed neighbour: each group is the other's only nearest neighbour in the link direction. | `AXIS_SINGLE_NEIGHBOUR` (0) | `PERP_NEIGHBOUR` (3) |
| Compatible multi-neighbour: at least one group has multiple nearest neighbours in the link direction. | `AXIS_MULTI_NEIGHBOUR` (2) | `PERP_NEIGHBOUR` (3) |
| Perfect buddies | `AXIS_ALIGNED` (1) | `PERP_ALIGNED` (4) |
| Half buddies | `AXIS_ALIGNED_UNSURE` (5) | — (`UNDECIDED`) |

Container fallbacks have no along-axis or cross-axis variants:

| Merge being done | Container priority |
|------------------|--------------------|
| Join groups with a direct link. | `CONTAINER_LINKED` (6) |
| Join groups via a shared hub, or join perfect same-side or one-to-one opposite directed port pairs on the same container. | `CONTAINER_ALIGNED` (7) |
| Join ordinal neighbours without requiring a direct link or shared hub. Opposite directed port pairs still have to pass the buddy-quality check. | `CONTAINER_NEIGHBOUR` (8) |

**Container adjustments.** All base priorities above except `AXIS_SINGLE_NEIGHBOUR` (which stays at **0**) add `ContainerMergeType.priorityAdjustment`. The adjustment uses the groups' current container memberships:

- **+0 `WITHIN_LIVE_CONTAINER`:** The groups share a [live container](#live-containers), and all of one group's containers are also in the other group's set.
- **+20 `JOINING_EXTRA_CONTAINERS`:** The groups share a live container, but each group also belongs to at least one container the other doesn't. Those extra containers do not have to be live.
- **+30 `NO_LIVE_CONTAINER`:** The groups do not share a live container, even if they share one that is not live yet.

For example, in `d02_10` on Y-first, the ordinal merge of the flat branches scores **8 + 20 = 28**, ahead of the direct `mid1 → mid2` merge at **6 + 30 = 36**.

`PriorityRule.UNDECIDED` (`-1`) = “not my concern, try next rule”.
`INVALID_MERGE` / `ILLEGAL_PRIORITY` from the strategy reject the option.

## Registration order

In `GeneratorBasedGroupingStrategyImpl.setupMergeState` (order is significant):

1. `DirectedNeighbourPriorityRule(true)` — axis directed neighbours
2. `BuddyPriorityRule(true)` — axis buddies
3. `ContainerPriorityRule` — in-container (linked / aligned / ports / ordinal)
4. `DirectedNeighbourPriorityRule(false)` — perpendicular directed neighbours
5. `BuddyPriorityRule(false)` — perpendicular buddies

Axis rules run first so in-axis work beats perpendicular and container residual when both could apply. The `axis` flag also changes link masks (`inContainer` inverted for axis vs perp neighbour checks).

## Summary

| Rule | `axis` | Handles | Returns |
|------|--------|---------|---------|
| `DirectedNeighbourPriorityRule` | `true` | Directed A↔B along axis; skips aligned options | 0 single, 2 multi, else `UNDECIDED` / invalid |
| `BuddyPriorityRule` | `true` | Buddy merges (`alignedGroup` set) on axis hub side | 1 perfect, 5 half, else `UNDECIDED` |
| `ContainerPriorityRule` | n/a | When ≥1 side has no directed leavers in a live container; same-side ports or 1:1 opposite (`alignedSide` set) → 7 | 6 / 7 / 8 |
| `DirectedNeighbourPriorityRule` | `false` | Directed A↔B perpendicular to axis | 3 |
| `BuddyPriorityRule` | `false` | Buddy merges on perpendicular hub side | 4 perfect only |

---

## DirectedNeighbourPriorityRule

Scores **directed** pairwise merges (no `alignedGroup`). A and B must list each other as nearest neighbours under the rule's link masks.

```mermaid
flowchart LR
  A -- RIGHT --> B
  B -- LEFT --> A
```

| Situation | Priority |
|-----------|----------|
| Along-axis rule: each group is the other's only nearest neighbour in the link direction. | **0** `AXIS_SINGLE_NEIGHBOUR` |
| Along-axis rule: the pair has multiple nearest neighbours but passes the compatible subgroup check. | **2** `AXIS_MULTI_NEIGHBOUR` |
| Cross-axis rule: the pair is a mutual single or passes the compatible subgroup check under that rule's masks. | **3** `PERP_NEIGHBOUR` |
| The groups are mutual nearest neighbours but are neither a mutual single nor a compatible subgroup. | `INVALID_MERGE` |
| No directed link, `alignedGroup` is set, or either group does not list the other as a nearest neighbour. The along-axis rule also defers if the link runs across a known axis. | `UNDECIDED` |

The compatible subgroup check requires one group to have only the other as its nearest neighbour in the link direction and no neighbours perpendicular to the link under the subgroup mask.

---

## BuddyPriorityRule

Scores **buddy** merges only (`alignedGroup != null`). Both buddies must have the same nearest-neighbour set toward the hub on `alignedSide`, and that set must include the hub. They must share a [live container](#live-containers). For the along-axis rule, any live container shared by the hub and either buddy must also allow `alignedSide`.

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

The [buddy-quality check](#perfect-and-half-buddies) looks perpendicular to the hub direction, along the proposed placement of the two buddies.

| Situation | Priority |
|-----------|----------|
| Along-axis rule: the pair passes the hub and container checks and is a perfect match. | **1** `AXIS_ALIGNED` |
| Along-axis rule: the pair passes those checks but is only a half match. | **5** `AXIS_ALIGNED_UNSURE` |
| Cross-axis rule: the pair passes its hub and container checks and is a perfect match. | **4** `PERP_ALIGNED` |
| The pair is not a buddy candidate, fails the hub or container checks, or has quality `NO`. The cross-axis rule also defers for half buddies. | `UNDECIDED` |

---

## ContainerPriorityRule

Applies when **at least one** of A or B has no directed nearest-neighbour leavers into groups that sit only in [live containers](#live-containers). If both still have such directed leavers → `UNDECIDED` (directed neighbour / buddy rules should finish first).

```mermaid
flowchart LR
  subgraph container["live container"]
    direction LR
    A --- B
  end
```

| Situation | Priority |
|-----------|----------|
| A↔B link | **6** `CONTAINER_LINKED` |
| No A↔B link, but `alignedGroup` set | **7** `CONTAINER_ALIGNED` |
| Same-side or opposite directed ports on one container — see buddy quality below | **7** / **8** / `UNDECIDED` |
| No link, no hub (ordinal / unconnected) | **8** `CONTAINER_NEIGHBOUR` |

Directed port pairs reuse the [buddy-quality check](#perfect-and-half-buddies):

| `BuddyType` | Container priority |
|-------------|-------------------|
| Perfect | **7** `CONTAINER_ALIGNED`, or **8** `CONTAINER_NEIGHBOUR` for an ordinal opposite pair |
| Half | `UNDECIDED` |
| No | `UNDECIDED` |

The same check applies to ordinal opposite pairs, even when `alignedSide` is unset. Opposite pairs check nearest neighbours along the port direction; same-side pairs check across it.

---

## Notes

**Rules vs generators**

Generators cast a wide net; rules are the gate. A generator may propose an option that every rule leaves `UNDECIDED` — that becomes `ILLEGAL_PRIORITY` and is dropped.
