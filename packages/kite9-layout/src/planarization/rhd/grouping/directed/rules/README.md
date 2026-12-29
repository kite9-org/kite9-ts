# Merge scorers

Generators propose `DirectedMergeOption`s; **scorers** (`DirectedMergeScorer`) decide whether a proposed option applies and what priority it gets via `score(mo, ms)`. `scoreMergeOption` / `scoreDirectedMergeOption` evaluate scorers in ascending `minimumPossibleScore()` order, take the **minimum** finite score, and **short-circuit** when the next scorer’s floor cannot beat the best so far (lower number = preferred). Plane/contradiction gates run first (`precheckDirectedMerge`).

Each scorer is **filter-in only**: it returns a number when its predicate holds, otherwise `null`. There is no `UNDECIDED` hand-off between scorers.

Scorers do **not** invent candidates — see [`../../generator/README.md`](../../generator/README.md). Shared predicates live in [`predicates.ts`](predicates.ts).

## Three stages

**Stage 1 — layers.** Along-axis directed merges. Stage 1 never consults container liveness.

**Stage 2 — perpendicular.** Cross-axis directed merges. `PerpLinkedScorer` scores when either group is in a live container.

**Stage 3 — live containers.** Remaining merges. Stage-3 scorers return a score only when `getCommonLiveContainers(a, b, mp)` is non-empty.

Scores are exact bases from [`priorities.ts`](../merge/priorities.ts) — there is no container nudge.

## Live containers

Grouping works from the innermost containers out. A container becomes **live** on a plane when its child containers are complete and the grouping strategy opens that plane for merges. Once the plane itself is complete, it leaves the live set and its groups are promoted to the parent, if there is one.

Use **live container** as the term. Liveness is `isContainerLive(c, mp)` only — undirected-live does not count as live for X/Y.

## Priority scale

Numeric bases, display names, and `ILLEGAL_PRIORITY`: see [`priorities.ts`](../merge/priorities.ts) only (`MERGE_PRIORITY_BASES` / `mergePriorityLabel`). Do not restate the ladder here.

## Summary

| Scorer | Stage | Floor (see `priorities.ts`) | Filter-in |
|--------|-------|------------------------------|-----------|
| `DirectedSingleScorer` | 1 | `AXIS_SINGLE_NEIGHBOUR` | Mutual directed NN singles along the plane axis |
| `DirectedMultiScorer` | 1 | `AXIS_MULTI_NEIGHBOUR` | Mutual directed NN + compatible subgroup, along the axis |
| `PerpLinkedScorer` | 2 | `PERP_LINKED` | Cross-axis directed link, mutual nearest single or compatible multi; either group in a live container |
| `SameOrientationScorer` | 3 | `CONTAINER_SAME_SIDE` | Same compass side on a shared live container (ordered `|Δorder|===1` or unordered peers) |
| `ContainerUndirectedScorer` | 3 | `CONTAINER_UNDIRECTED` | Undirected A↔B, shared live container |
| `ContainerContentsScorer` | 3 | `CONTAINER_CONTENTS` | Unlinked body / null / residual contents on a shared live container |
| `ContainerResidualScorer` | 3 | `CONTAINER_CONTENTS` | Residual unlinked body pairs; side pairs do not score here |
| `ContainerSidesScorer` | 3 | `CONTAINER_SIDES` | Side↔body, side↔null, opposite, L-shape, mixed↔side |

---

## DirectedSingleScorer / DirectedMultiScorer

Directed A↔B mutual nearest neighbours along the plane axis. Singles require both sides size 1. Multi requires the compatible-subgroup check. Cross-axis links are not stage 1.

## PerpLinkedScorer

Stage 2. Cross-axis directed A↔B (mutual nearest single, or compatible multi). Either group must be in a live container. This rung runs before live-container stacking so a remaining directed edge is consumed first.

## SameOrientationScorer

Stage 3. Same compass side on a shared live container, reading CSI side buckets plus current group orientations. Layout stacks perpendicular to that side. Ordered body is `CONTAINER_CONTENTS`, not same-side.

## ContainerUndirectedScorer

Stage 3. A and B share an undirected link. Both groups must share a live container, and the leavers gate must pass.

## ContainerContentsScorer / ContainerResidualScorer

Stage 3. Unlinked `"body"` peers, `direction: null` hubs/bare leaves, and mixed residuals with no remaining compass side. Ordered body requires `|Δorder|===1` when both orders are set. Residual ordinal neighbours score here only while both groups are body/contents.

## ContainerSidesScorer

Stage 3. Last container score: assemble the finished body with the sides, and join sides to each other. Completing a container is a lifecycle side-effect of these merges, not a scored option.
