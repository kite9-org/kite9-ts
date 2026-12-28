# Merge scorers

Generators propose `DirectedMergeOption`s; **scorers** (`DirectedMergeScorer`) decide whether a proposed option applies and what priority it gets via `score(mo, ms)`. `scoreMergeOption` / `scoreDirectedMergeOption` evaluate scorers in ascending `minimumPossibleScore()` order, take the **minimum** finite score, and **short-circuit** when the next scorer’s floor cannot beat the best so far (lower number = preferred). Plane/contradiction gates run first (`precheckDirectedMerge`).

Each scorer is **filter-in only**: it returns a number when its predicate holds, otherwise `null`. There is no `UNDECIDED` hand-off between scorers.

Scorers do **not** invent candidates — see [`../../generator/README.md`](../../generator/README.md). Shared predicates live in [`predicates.ts`](predicates.ts).

## Two stages

**Stage 1 — layers.** Along-axis directed merges. Stage 1 never consults container liveness.

**Stage 2 — live containers.** Remaining merges. A stage-2 scorer returns a score only when `getCommonLiveContainers(a, b, mp)` is non-empty. Pairs with no common live container wait until both groups promote into one.

A merge is either an axis merge or a live-container merge. Scores are exact bases from [`priorities.ts`](../merge/priorities.ts) — there is no container nudge.

## Live containers

Grouping works from the innermost containers out. A container becomes **live** on a plane when its child containers are complete and the grouping strategy opens that plane for merges. Once the plane itself is complete, it leaves the live set and its groups are promoted to the parent, if there is one.

Use **live container** as the term. Liveness is `isContainerLive(c, mp)` only — undirected-live does not count as live for X/Y.

## Priority scale

Numeric bases, display names, and `ILLEGAL_PRIORITY`: see [`priorities.ts`](../merge/priorities.ts) only (`MERGE_PRIORITY_BASES` / `mergePriorityLabel`). Do not restate the ladder here.

## Summary

| Scorer | Floor (see `priorities.ts`) | Filter-in |
|--------|------------------------------|-----------|
| `DirectedSingleScorer` | `AXIS_SINGLE_NEIGHBOUR` | Mutual directed NN singles along the plane axis |
| `DirectedMultiScorer` | `AXIS_MULTI_NEIGHBOUR` | Mutual directed NN + compatible subgroup, along the axis |
| `SameOrientationScorer` | `CONTAINER_SAME_SIDE` | Same compass side on a shared live container (ordered `|Δorder|===1` or unordered peers) |
| `ContainerLinkedScorer` | `CONTAINER_LINKED` | Cross-axis directed link or undirected A↔B, shared live container |
| `ContainerContentsScorer` | `CONTAINER_CONTENTS` | Unlinked body / null / residual contents on a shared live container |
| `ContainerResidualScorer` | `CONTAINER_CONTENTS` | Residual unlinked body pairs; side pairs do not score here |
| `ContainerSidesScorer` | `CONTAINER_SIDES` | Side↔body, side↔null, opposite, L-shape, mixed↔side |

---

## DirectedSingleScorer / DirectedMultiScorer

Directed A↔B mutual nearest neighbours along the plane axis. Singles require both sides size 1. Multi requires the compatible-subgroup check. Cross-axis links are not stage 1.

## SameOrientationScorer

Same compass side on a shared live container, reading CSI side buckets plus current group orientations. Layout stacks perpendicular to that side. Ordered body is `CONTAINER_CONTENTS`, not same-side.

## ContainerLinkedScorer

A and B share a link that is not a stage-1 layer merge: cross-axis directed (mutual nearest single, or compatible multi) or undirected (leavers gate). Both groups must share a live container. Linked pairs merge ahead of groups that only share a live container.

## ContainerContentsScorer / ContainerResidualScorer

Unlinked `"body"` peers, `direction: null` hubs/bare leaves, and mixed residuals with no remaining compass side. Ordered body requires `|Δorder|===1` when both orders are set. Residual ordinal neighbours score here only while both groups are body/contents.

## ContainerSidesScorer

Last container score: assemble the finished body with the sides, and join sides to each other. Completing a container is a lifecycle side-effect of these merges, not a scored option.
