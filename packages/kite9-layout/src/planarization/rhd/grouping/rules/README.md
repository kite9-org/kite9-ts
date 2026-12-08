# Priority rules

Generators propose `MergeOption`s; **rules** decide whether a proposed pair is allowed and what priority it gets. `AbstractRuleBasedGroupingStrategy.canGroupsMerge` walks the rule list in order and returns the first non-`UNDECIDED` result (lower number = preferred).

Rules do **not** invent candidates — see [`../generators/README.md`](../generators/README.md).

## Perfect and half buddies

A **buddy merge** joins two groups that share the same nearest neighbours toward a common hub. The groups are placed side by side if the hub is above or below them, or stacked if the hub is to their left or right.

The [buddy-quality check](buddy-quality.ts) looks along the proposed placement: left/right for a side-by-side pair, up/down for a stack. Given a candidate `(A, B)`:

- **Perfect (`PERFECT_BUDDY`)**: A already lists B as a nearest neighbour, or A and B have identical nearest-neighbour sets on at least one side (including when both sets are empty).
- **Half (`HALF_BUDDY`)**: The perfect check fails, but at least one of the two possible orders has no known group between A and B. For example, if C is a nearest neighbour to the right of A and to the left of B, it blocks the A–B order; the B–A order may still be clear.
- **Neither (`NO`)**: The perfect check fails and both orders have a known group between A and B.

Perfect buddies can score in either buddy rule. Half buddies score in both buddy rules: `AXIS_ALIGNED_UNSURE` along-axis and `PERP_ALIGNED_UNSURE` cross-axis. Same-side port chains and ordered body content score as AXIS/PERP **neighbours** (consecutive → single), not as a separate container decade.

## Live containers

Grouping works from the innermost containers out. A container becomes **live** when its child containers are complete and the grouping strategy opens it for merges. Once the container itself is complete, it leaves the live set and its groups are promoted to the parent, if there is one.

## Along-axis and cross-axis rules

Groups start with no committed axis (`UNKNOWN`). An undirected link by itself neither picks an axis nor earns an axis priority — undirected decades score under `ContainerPriorityRule`. Ordered **body** neighbours inside a container with a directed layout still score on AXIS/PERP via container order. Other residual pairs fall through to `CONTAINER_NEIGHBOUR`.

A directed link can pick the axis for the very first merge between two `UNKNOWN` groups: left/right selects `X_FIRST_MERGE`, and up/down selects `Y_FIRST_MERGE`. A directed buddy merge can also establish the axis from the hub direction. Later merges with a group that already has an axis use that plane when the groups are compatible.

When an `X_FIRST_MERGE` group and a `Y_FIRST_MERGE` group contain the same leaves and neither has any directed links left to resolve in its plane, the strategy combines them into a single `UNKNOWN` group.

## Priority scale

Bases from `AbstractRuleBasedGroupingStrategy` sit on decades. The first rule to return a score determines the base; the merge queue compares **base + in-class container modifier**, with lower numbers first.

| Merge being done | Along-axis | Cross-axis | Undirected |
|------------------|------------|------------|------------|
| Single neighbour | `AXIS_SINGLE_NEIGHBOUR` (0) | `PERP_SINGLE_NEIGHBOUR` (30) | `UNDIRECTED_SINGLE_NEIGHBOUR` (80) |
| Perfect buddies / shared hub | `AXIS_ALIGNED` (10) | `PERP_ALIGNED` (40) | `UNDIRECTED_ALIGNED` (90) |
| Compatible multi-neighbour | `AXIS_MULTI_NEIGHBOUR` (20) | `PERP_MULTI_NEIGHBOUR` (50) | `UNDIRECTED_MULTI_NEIGHBOUR` (100) |
| Half buddies | `AXIS_ALIGNED_UNSURE` (60) | `PERP_ALIGNED_UNSURE` (70) | — |
| Residual unlinked in-container | — | — | `CONTAINER_NEIGHBOUR` (110) |

**Container order → AXIS/PERP.** Consecutive same-orientation (`Direction` or `"body"`) pairs on a live incomplete container score as single neighbours on the matching plane (body + L/R → X-first; body + U/D → Y-first; L/R sides → Y-first; U/D sides → X-first).

`FIXED_ON_CREATION` is a layout set-point, not a priority decade.

**Container modifiers (in-class).** Added to every base except `AXIS_SINGLE_NEIGHBOUR`, which stays at **0**:

- **+0 `WITHIN_LIVE_CONTAINER`**
- **+1 `JOINING_EXTRA_CONTAINERS`**
- **+2 `NO_LIVE_CONTAINER`**

Examples: `PERP_SINGLE_NEIGHBOUR` with no live container scores **32**; `CONTAINER_NEIGHBOUR` joining extra containers scores **111**.

## Registration order

1. `OrderedContainerNeighbourPriorityRule(true)` — axis ordered container adjacency
2. `ContainerCompletionPriorityRule(true)` — axis bucket-complete opposite sides / cross-kind
3. `DirectedNeighbourPriorityRule(true)` — axis directed neighbours
4. `BuddyPriorityRule(true)` — axis buddies
5. `ContainerPriorityRule` — undirected linked/aligned + residual `CONTAINER_NEIGHBOUR`
6. `OrderedContainerNeighbourPriorityRule(false)` — perpendicular ordered container adjacency
7. `ContainerCompletionPriorityRule(false)` — perpendicular bucket-complete opposite sides / cross-kind
8. `DirectedNeighbourPriorityRule(false)` — perpendicular directed neighbours
9. `BuddyPriorityRule(false)` — perpendicular buddies

Special values: `UNDECIDED` (`-1`), `ILLEGAL_PRIORITY` (`1000`).

## Summary

| Rule | `axis` | Handles | Returns |
|------|--------|---------|---------|
| `OrderedContainerNeighbourPriorityRule` | `true` | Consecutive same-orientation in-container | 0 single |
| `ContainerCompletionPriorityRule` | `true` | Both-complete opposite sides or cross-kind | 0 single |
| `DirectedNeighbourPriorityRule` | `true` | Directed A↔B along axis | 0 single, 20 multi |
| `BuddyPriorityRule` | `true` | Buddy merges on axis hub side | 10 perfect, 60 half |
| `ContainerPriorityRule` | n/a | Undirected linked/aligned; residual unlinked | 80 / 90 / 110 |
| `OrderedContainerNeighbourPriorityRule` | `false` | Consecutive same-orientation in-container | 30 single |
| `ContainerCompletionPriorityRule` | `false` | Both-complete opposite sides or cross-kind | 30 single |
| `DirectedNeighbourPriorityRule` | `false` | Directed A↔B perpendicular | 30 single, 50 multi |
| `BuddyPriorityRule` | `false` | Buddy merges on perpendicular hub side | 40 perfect, 70 half |

---

## OrderedContainerNeighbourPriorityRule

Scores consecutive same-orientation (`Direction` or `"body"`) pairs on a shared live incomplete container (no `alignedGroup`). Plane match: body + L/R → X-first; body + U/D → Y-first; L/R sides → Y-first; U/D sides → X-first.

| Situation | Priority |
|-----------|----------|
| Along-axis rule: consecutive same orientation on matching plane. | **0** `AXIS_SINGLE_NEIGHBOUR` |
| Cross-axis rule: consecutive same orientation on matching plane. | **30** `PERP_SINGLE_NEIGHBOUR` |
| Not consecutive, directions differ, container not live, or plane mismatch. | `UNDECIDED` |

---

## ContainerCompletionPriorityRule

Scores bucket-complete partners on a shared live incomplete container (no `alignedGroup`): both `total === count`, and either opposite compass sides (L↔R, U↔D) or cross-kind (side ↔ body ↔ null). Plane follows the side normal (L/R → X-first; U/D → Y-first) or body layout — unlike same-side consecutive ports (L/R → Y-first). Proposed by `ContainerCompletionGenerator`.

| Situation | Priority |
|-----------|----------|
| Along-axis rule: matching completion pair. | **0** `AXIS_SINGLE_NEIGHBOUR` |
| Cross-axis rule: matching completion pair. | **30** `PERP_SINGLE_NEIGHBOUR` |
| Not both complete, not a completion pair, or plane mismatch. | `UNDECIDED` |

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
| Along-axis rule: the pair has multiple nearest neighbours but passes the compatible subgroup check. | **20** `AXIS_MULTI_NEIGHBOUR` |
| Cross-axis rule: each group is the other's only nearest neighbour in the link direction. | **30** `PERP_SINGLE_NEIGHBOUR` |
| Cross-axis rule: the pair has multiple nearest neighbours but passes the compatible subgroup check under that rule's masks. | **50** `PERP_MULTI_NEIGHBOUR` |
| The groups are mutual nearest neighbours but are neither a mutual single nor a compatible subgroup. | `UNDECIDED` |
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
| Along-axis rule: the pair passes the hub and container checks and is a perfect match. | **10** `AXIS_ALIGNED` |
| Along-axis rule: the pair passes those checks but is only a half match. | **60** `AXIS_ALIGNED_UNSURE` |
| Cross-axis rule: the pair passes its hub and container checks and is a perfect match. | **40** `PERP_ALIGNED` |
| Cross-axis rule: the pair passes those checks but is only a half match. | **70** `PERP_ALIGNED_UNSURE` |
| The pair is not a buddy candidate, fails the hub or container checks, or has quality `NO`. | `UNDECIDED` |

---

## ContainerPriorityRule

Undirected in-container and residual ordinal. Ordered consecutives and bucket-complete opposite/cross-kind pairs are handled by `OrderedContainerNeighbourPriorityRule` / `ContainerCompletionPriorityRule`. Applies when **at least one** of A or B has no directed nearest-neighbour leavers into live-container-only groups.

| Situation | Priority |
|-----------|----------|
| Undirected A↔B link in-container | **80** `UNDIRECTED_SINGLE_NEIGHBOUR` |
| Undirected buddy (`alignedGroup` set) | **90** `UNDIRECTED_ALIGNED` |
| Residual unlinked in-container | **110** `CONTAINER_NEIGHBOUR` |
| Otherwise | `UNDECIDED` |

---

## Notes

**Rules vs generators**

Generators cast a wide net; rules are the gate. A generator may propose an option that every rule leaves `UNDECIDED` — that becomes `ILLEGAL_PRIORITY` and is dropped.
