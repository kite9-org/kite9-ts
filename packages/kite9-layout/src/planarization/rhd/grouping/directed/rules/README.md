# Merge scorers

Generators propose `DirectedMergeOption`s; **scorers** (`DirectedMergeScorer`) decide whether a proposed option applies and what priority it gets via `score(mo, ms)`. `scoreMergeOption` / `scoreDirectedMergeOption` evaluate scorers in ascending `minimumPossibleScore()` order, take the **minimum** finite score, and **short-circuit** when the next scorer’s floor cannot beat the best so far (lower number = preferred). Plane/contradiction gates run first (`precheckDirectedMerge`).

Each scorer is **filter-in only**: it returns a number when its predicate holds, otherwise `null`. There is no `UNDECIDED` hand-off between scorers.

Scorers do **not** invent candidates — see [`../../generator/README.md`](../../generator/README.md). Shared predicates live in [`predicates.ts`](predicates.ts).

## Perfect and half buddies

A **buddy merge** joins two groups that share the same nearest neighbours toward a common hub. The groups are placed side by side if the hub is above or below them, or stacked if the hub is to their left or right.

The [buddy-quality check](buddy-quality.ts) looks along the proposed placement: left/right for a side-by-side pair, up/down for a stack. Given a candidate `(A, B)`:

- **Perfect (`PERFECT_BUDDY`)**: A already lists B as a nearest neighbour, or A and B have identical nearest-neighbour sets on at least one side (including when both sets are empty).
- **Half (`HALF_BUDDY`)**: The perfect check fails, but at least one of the two possible orders has no known group between A and B. For example, if C is a nearest neighbour to the right of A and to the left of B, it blocks the A–B order; the B–A order may still be clear.
- **Neither (`NO`)**: The perfect check fails and both orders have a known group between A and B.

`BuddyPerfectScorer` / `BuddyHalfScorer` each have axis and perp instances (floors 10/40 and 60/70).

## Live containers

Grouping works from the innermost containers out. A container becomes **live** when its child containers are complete and the grouping strategy opens it for merges. Once the container itself is complete, it leaves the live set and its groups are promoted to the parent, if there is one.

## Along-axis and cross-axis scorers

Groups start with no committed axis (UNDIRECTED). An undirected link by itself neither picks an axis nor earns an axis priority — undirected decades score under `UndirectedLinkedScorer` / `UndirectedAlignedScorer` / `ContainerResidualScorer`. Ordered **body** neighbours inside a container with a directed layout still score on AXIS/PERP via container order.

Axis vs perp are **separate scorers** with fixed decades (tight `minimumPossibleScore`). Shared predicates decide the match; the plane does not fold 0 vs 30 into one scorer.

A directed link can pick the axis for the very first merge between two `UNDIRECTED` groups: left/right selects `X_FIRST_MERGE`, and up/down selects `Y_FIRST_MERGE`. Later merges with a group that already has an axis use that plane when the groups are compatible.

## Priority scale

Bases from [`priorities.ts`](../merge/priorities.ts) sit on decades. The merge queue compares **base + in-class container modifier**, with lower numbers first.

| Merge being done | Along-axis | Cross-axis | Undirected |
|------------------|------------|------------|------------|
| Single neighbour | `AXIS_SINGLE_NEIGHBOUR` (0) | `PERP_SINGLE_NEIGHBOUR` (30) | `UNDIRECTED_SINGLE_NEIGHBOUR` (80) |
| Perfect buddies / shared hub | `AXIS_ALIGNED` (10) | `PERP_ALIGNED` (40) | `UNDIRECTED_ALIGNED` (90) |
| Compatible multi-neighbour | `AXIS_MULTI_NEIGHBOUR` (20) | `PERP_MULTI_NEIGHBOUR` (50) | `UNDIRECTED_MULTI_NEIGHBOUR` (100) |
| Half buddies | `AXIS_ALIGNED_UNSURE` (60) | `PERP_ALIGNED_UNSURE` (70) | — |
| X∪Y axis combine (NON-LAYOUT) | `AXIS_COMBINE` (75) | same | — |
| Residual unlinked in-container | — | — | `CONTAINER_NEIGHBOUR` (110) |

**Container modifiers (in-class).** Added to every base except `AXIS_SINGLE_NEIGHBOUR`, which stays at **0**:

- **+0 `WITHIN_LIVE_CONTAINER`**
- **+1 `JOINING_EXTRA_CONTAINERS`**
- **+2 `NO_LIVE_CONTAINER`**

## Registration order (ascending floor)

Owned by `AbstractDirectedGroupingStrategy.scorers`:

1. `SameOrientationScorer(true)` — 0
2. `ContainerCompletionScorer(true)` — 0
3. `DirectedSingleScorer(true)` — 0
4. `BuddyPerfectScorer(true)` — 10
5. `DirectedMultiScorer(true)` — 20
6. `SameOrientationScorer(false)` — 30
7. `ContainerCompletionScorer(false)` — 30
8. `DirectedSingleScorer(false)` — 30
9. `BuddyPerfectScorer(false)` — 40
10. `DirectedMultiScorer(false)` — 50
11. `BuddyHalfScorer(true)` — 60
12. `BuddyHalfScorer(false)` — 70
13. `UndirectedLinkedScorer` — 80
14. `UndirectedAlignedScorer` — 90
15. `ContainerResidualScorer` — 110

If no scorer matches: `ILLEGAL_PRIORITY` (`1000`).

## Summary

| Scorer | Floor | Filter-in |
|--------|-------|-----------|
| `SameOrientationScorer(axis/perp)` | 0 / 30 | Same-orientation on live incomplete (ordered `|Δorder|===1` or unordered both-null); Ordered plane map along/cross |
| `ContainerCompletionScorer(axis/perp)` | 0 / 30 | Bucket-complete completion pair; Completion plane map (L-shape → perp only) |
| `DirectedSingleScorer(axis/perp)` | 0 / 30 | Mutual directed NN singles; axis skips cross-axis links; blocked while orthogonal live sides remain (seed stubs excepted) |
| `BuddyPerfectScorer(axis/perp)` | 10 / 40 | Hub NN equality + PERFECT quality |
| `DirectedMultiScorer(axis/perp)` | 20 / 50 | Mutual directed NN + compatible subgroup |
| `BuddyHalfScorer(axis/perp)` | 60 / 70 | Hub NN equality + HALF quality |
| `UndirectedLinkedScorer` | 80 | Undirected A↔B + leavers gate |
| `UndirectedAlignedScorer` | 90 | `alignedGroup` set, no A↔B link, leavers gate |
| `ContainerResidualScorer` | 110 | No link, no aligned hub, leavers gate |

---

## SameOrientationScorer

Same-orientation (`Direction` or `"body"`) pairs on a shared live incomplete container (no `alignedGroup`): ordered `|Δorder| === 1`, or unordered both-`order`-null side peers (e.g. `-dlN`). Plane: body + L/R → X-first; body + U/D → Y-first; L/R sides → Y-first; U/D sides → X-first (`UNDIRECTED` counts as along for compass).

## ContainerCompletionScorer

Bucket-complete partners: opposite compass, adjacent L-shape (UP+RIGHT, …), or cross-kind (side ↔ body ↔ null). L-shapes always match the **perp** instance. Proposed by `ContainerCompletionGenerator`.

## DirectedSingleScorer / DirectedMultiScorer

Directed A↔B mutual nearest neighbours (masks not in-container-only). Singles require both sides size 1. Multi requires the compatible-subgroup check. Axis instances skip cross-axis links and have **no** in-container restriction (PRIORITISATION.md P0). Perp singles/multi still skip while either endpoint has a live orthogonal sibling side (L-shape completion first), except single-sided seed stubs (`isDirectedStubPartner`).

## BuddyPerfectScorer / BuddyHalfScorer

Require `alignedGroup` + hub nearest-neighbour equality + shared live container. Quality from [buddy-quality](buddy-quality.ts).

## UndirectedLinkedScorer / UndirectedAlignedScorer / ContainerResidualScorer

Residual undirected / ordinal scoring with the leavers gate (at least one of A/B has no directed nearest-neighbour leavers into live-container-only groups). Under min-score they may also match pairs that directed scorers already claimed; the lower decade wins and higher floors short-circuit.
