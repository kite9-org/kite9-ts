# Merge scorers

Generators propose `DirectedMergeOption`s; **scorers** (`DirectedMergeScorer`) decide whether a proposed option applies and what priority it gets via `score(mo, ms)`. `scoreMergeOption` / `scoreDirectedMergeOption` evaluate scorers in ascending `minimumPossibleScore()` order, take the **minimum** finite score, and **short-circuit** when the next scorer’s floor cannot beat the best so far (lower number = preferred). Plane/contradiction gates run first (`precheckDirectedMerge`).

Each scorer is **filter-in only**: it returns a number when its predicate holds, otherwise `null`. There is no `UNDECIDED` hand-off between scorers.

Scorers do **not** invent candidates — see [`../../generator/README.md`](../../generator/README.md). Shared predicates live in [`predicates.ts`](predicates.ts).

## Four purposes

**LAYERS.** Along-axis directed merges, same-side neighbour fusion along the construction axis, and empty-middle opposite-side spans. Layout writes purpose `LAYERS` only when that compound fuses a layer. Stage 1 never consults container liveness except for the two container-axis rungs, which require a live container.

**LAYER_ORDERING.** Construction-axis same-side stacks, then cross-axis directed links.

**CONTAINER_BOUNDS.** Container merges whose two ends have different container-id sets. These set container extents.

**CONTAINER_ORDERING.** Remaining merges whose two ends have the same container-id sets: undirected links, body and contents, and side joins inside those containers.

Stage-3 scorers return a score only when `getCommonLiveContainers(a, b, mp)` is non-empty. Axis-side and perpendicular-side scorers are shared; layout assigns `CONTAINER_BOUNDS` when the ends have different container ids.

Scores are exact bases from [`priorities.ts`](../priorities.ts). `CONTAINER_PERP_SIDE` adds the direction modifier from that file for each compass role of either group on every shared live container.

## Live containers

Grouping works from the innermost containers out. A container becomes **live** on a plane when its child containers are complete and the grouping strategy opens that plane for merges. Once the plane itself is complete, it leaves the live set and its groups are promoted to the parent, if there is one.

Use **live container** as the term. Liveness is `isContainerLive(c, mp)` only — undirected-live does not count as live for X/Y.

## Priority scale

Numeric bases, display names, and `ILLEGAL_PRIORITY`: see [`priorities.ts`](../priorities.ts) only (`MERGE_PRIORITY_BASES` / `mergePriorityLabel`). Do not restate the ladder here.

## Summary

| Scorer | Purpose | Floor (see `priorities.ts`) | Filter-in |
|--------|---------|------------------------------|-----------|
| `DirectedSingleScorer` | `LAYERS` | `AXIS_SINGLE_NEIGHBOUR` | Mutual directed NN singles along the plane axis |
| `AxisContainerNeighbourScorer` | `LAYERS` | `AXIS_CONTAINER_NEIGHBOUR` | Same-side neighbours along the construction axis on a shared live container |
| `AxisContainerOppositeSidesScorer` | `LAYERS` | `AXIS_CONTAINER_OPPOSITE_SIDES` | Opposite construction-axis sides, empty body, one layer-capable group per side |
| `DirectedMultiScorer` | `LAYERS` | `AXIS_MULTI_NEIGHBOUR` | Mutual directed NN + compatible subgroup, along the axis |
| `SameOrientationScorer` | `LAYER_ORDERING` | `CONTAINER_SIDE_PERFECT` / `CONTAINER_SIDE_PERP_LINKS` | Same construction-axis side on a shared live container. Demotes when a live group outside the pair occupies a perpendicular side of a container the pair also meets. |
| `PerpLinkedScorer` | `LAYER_ORDERING` | `PERP_LINKED` | Cross-axis directed link, mutual nearest single or compatible multi; either group in a live container |
| `ContainerUndirectedScorer` | `CONTAINER_ORDERING` | `CONTAINER_UNDIRECTED` | Undirected A↔B, shared live container |
| `ContainerContentsScorer` | `CONTAINER_ORDERING` | `CONTAINER_NEIGHBOUR` | Unlinked body-only contents on a shared live container |
| `ContainerResidualScorer` | `CONTAINER_ORDERING` | `CONTAINER_NEIGHBOUR` | Residual unlinked body pairs; side pairs do not score here |
| `ContainerSidesScorer` | `CONTAINER_BOUNDS` / `CONTAINER_ORDERING` | `CONTAINER_AXIS_SIDE` | One construction-axis side joined to its content. Matching container-id sets are `CONTAINER_ORDERING`. |
| `ContainerOtherSidesScorer` | `CONTAINER_BOUNDS` / `CONTAINER_ORDERING` | `CONTAINER_PERP_SIDE` plus the direction modifier | Perpendicular sides joined to each other or to the axis group. Matching container-id sets are `CONTAINER_ORDERING`. |

---

## DirectedSingleScorer / DirectedMultiScorer

Directed A↔B mutual nearest neighbours along the plane axis. Singles require both sides size 1. Multi requires the compatible-subgroup check. Cross-axis links are not LAYERS directed merges.

## AxisContainerNeighbourScorer

Same-side neighbours along the construction axis on a shared live container: up/down on X-first, left/right on Y-first. Layout is the construction axis so the pair fuses into one layer (`HORIZONTAL` on X-first, `VERTICAL` on Y-first). Purpose is `LAYERS` when both children are layer-capable, otherwise `LAYER_ORDERING`.

## AxisContainerOppositeSidesScorer

Opposite construction-axis sides, empty body, one layer-capable group on each side after neighbour fusion. Layout spans the container on the construction axis.

## PerpLinkedScorer

Cross-axis directed A↔B (mutual nearest single, or compatible multi). Either group must be in a live container. Construction-axis same-side stacks score ahead of this rung.

## SameOrientationScorer

Same construction-axis side on a shared live container, reading CSI side buckets plus current group orientations: left/right on X-first, up/down on Y-first. Layout stacks along the side on the plane’s ordering axis (`VERTICAL` on X-first, `HORIZONTAL` on Y-first) so left/right ports share a column and up/down ports share a row. Ordered body is `CONTAINER_NEIGHBOUR`, not same-side. When `hasExternalPerpLinkedGroup` finds a live group outside the pair that occupies a perpendicular side of a container of either side, the score is `CONTAINER_SIDE_PERP_LINKS`. After the pair is absorbed, layout still classifies the merge as same-side so the purpose stays `LAYER_ORDERING`.

## ContainerUndirectedScorer

A and B share an undirected link. Both groups must share a live container, and the leavers gate must pass.

## ContainerContentsScorer / ContainerResidualScorer

Unlinked body-only peers, including hubs and bare leaves. Ordered body requires `|Δorder|===1` when both orders are set. Residual ordinal neighbours score here only while both groups are body-only.

## ContainerSidesScorer

Join one construction-axis side to its content. On X-first that is left or right to body; on Y-first that is up or down to body. Opposite pure sides with remaining body stay apart until a side has joined the content. The scorer withholds while either group still has a live construction-axis same-side partner on a live container the pair shares, or on another live container whose side still has an outgoing directed axis link. Incoming hub ports do not block completing the source container. Completing a container is a lifecycle side-effect of these merges, not a scored option.

## ContainerOtherSidesScorer

After axis-side assembly, attach the perpendicular sides to each other or to the axis group. On X-first that is up and down; on Y-first it is left and right. The scorer allows the merge only when both ends are complete on the shared live container: each group is the only live occupant of every compass-side bucket it occupies there, so both sides have gathered all of their directed leavers. Unfinished sides on other containers do not block this join. The returned score is `CONTAINER_PERP_SIDE` plus the direction modifier from [`priorities.ts`](../priorities.ts): down +1, left +2, right +3, and up +4, counted once for each compass role of either group on every shared live container. Body adds nothing.

---

## Merge priority and unsafe merges

The priority ladder ranks merge candidates; it does not prove that the resulting compound can occupy a rectangle. A merge should be eligible only if it can make a contiguous block **without cutting across a constraint that the diagram still needs to satisfy**. Nearest-neighbour checks approximate that test. The container fallbacks mostly don't perform it.

A **contradiction** is an unsatisfied diagram constraint, such as a directed link that can't be drawn in its authored direction. An **unsafe merge** is a grouping decision: its children can't form one rectangular block without overlapping another group or breaking a constraint that was satisfiable before the merge. A contradiction can be a symptom of an unsafe merge, but diagrams can also contain contradictions before grouping. For those, see [CONTRADICTIONS.md](CONTRADICTIONS.md).

### What makes a merge unsafe?

Consider just the horizontal projection where groups need to be separated horizontally. Write `A < B` for a required left-to-right order, not an ordinal or a preference. Swap left/right for up/down for the other projection. `X_FIRST_MERGE` and `Y_FIRST_MERGE` are merge planes, not necessarily the axis of the cut: in Y-first, a same-side stack cuts horizontally, as does a cross-axis RIGHT link.

If a merge puts all of `A` before all of `B` and makes `A ∪ B` an indivisible block, a third group `X` required by `A < X < B` has nowhere to go. The same applies to a longer path such as `A < X < Y < B`: looking for a single common neighbour will miss it. Conversely, an unrelated group that *could* be placed between `A` and `B` is not a blocker; only a group that *must* be there is.

For a complete, acyclic graph of indivisible blocks on one projection, there is a useful exact test: collapse the proposed pair to one vertex, dropping only edges internal to the pair for the collapse, and check for a cycle. An external path from one child back to the other becomes a cycle. Also check that any required order between the children agrees with the proposed polarity. If polarity is still free, at least one ordering must work. This gives an inductive check: after every valid contraction, the remaining blocks still have a legal order. An already cyclic input is a separate problem; a cycle introduced by contraction is a grouping problem.

The real layout needs two qualifications:

- Groups in separate rows can overlap in X without colliding. Treat contiguity as a requirement where a rectangle needs that space, or where the merge explicitly enforces a whole-side order. Checking each projection diagnoses ordering contradictions; it does not by itself prove a collision-free two-dimensional packing.
- A directed edge can constrain two leaves without constraining their entire compounds. If group `A` contains `A1` and `A2` and the required order is `A1 < B < A2`, an endpoint constraint may still fit in 2D; a horizontal split that puts `B` before or after *all* of `A` cannot satisfy it. The model must preserve leaf endpoints and any genuine whole-group constraints separately.

#### What the current code checks

[Generators](../../generator/README.md) propose candidates; they don't guarantee that all safe pairs are proposed. [`canGroupsMerge`](../AbstractDirectedGroupingStrategy.ts) checks plane compatibility and existing axis parents, then looks for two different outgoing directions to the same external group. The latter can catch a visible `A < X < B` contradiction when A and B see X in opposite directions. It doesn't search for `A < X < Y < B`, and it can miss constraints represented by separate leaves or working groups. It can also flag a conflict between compound directions even when the underlying endpoint constraints are individually consistent.

The queue compares exact base scores from [`priorities.ts`](../priorities.ts), and candidates are checked again when polled. The table below is ordered by base preference, not by [rule registration order](#summary).

`A`, `B`, `C`, and `H` name the groups in the ordinary merge scenario: `A` and `B` are the proposed pair, `C` is another participant when needed, and `H` is a hub. `X`, `Y`, and `Z` are reserved for confounding groups introduced to expose a possible unsafe merge. These are working groups, not necessarily separate glyphs or HTML IDs. Numbered names such as `A1` and `A2` are leaves of `A`.

### Priorities and unsafe-merge tests

| Priority (name) | Description | How can an unsafe merge occur? |
|---|---|---|
| `AXIS_SINGLE_NEIGHBOUR` | LAYERS. A and B have a directed link along the merge axis. B is A's only nearest neighbour in the link direction, and A is B's only nearest neighbour in reverse, on this plane. Farther directed links do not disqualify the pair. No live-container gate. **Control:** `test_P0000_AxisSingleNeighbour` | The merge cannot skip a required group on this axis when the required orders are visible. If `A < X < B` were required, A would have a nearer group to its right and B a nearer group to its left. The same holds for a longer intervening chain, so the pair would fail this tier. **Test:** n/a |
| `AXIS_CONTAINER_NEIGHBOUR` | LAYERS. Same-side neighbours along the construction axis on a shared live container: up/down on X-first, left/right on Y-first. Layout is the construction axis so the pair fuses into one layer. **Control:** `test_P0001_AxisContainerNeighbour` | Neighbour fusion can join non-adjacent ports on one side while a middle port remains. **Test:** n/a |
| `AXIS_CONTAINER_OPPOSITE_SIDES` | LAYERS. Opposite construction-axis sides of a live container with an empty body and one layer-capable group on each side. Layout spans the container. **Control:** `test_P0002_AxisContainerOppositeSides` | A spanning layer can close the container while an intervening constraint still needs the middle. **Test:** n/a |
| `AXIS_MULTI_NEIGHBOUR` | LAYERS. Compatible directed multi along the axis. On X-first, take three nearest-neighbour links pointing right: `A → B`, `A → H`, and `C → H`. A–B is multi, not single, because A has two choices. **Control:** `test_P0010_AxisMultiNeighbour` | The merge cannot skip a required group on the cut axis when the required orders are visible. H must be right of A, but need not be between A and B. If `A < X < B` (or a longer intervening path) is required, A and B stop being nearest neighbours, so the pair fails here just as it fails single-neighbour. **Test:** n/a |
| `CONTAINER_SIDE_PERFECT` | LAYER_ORDERING. Same construction-axis side on a shared live container when no outside live group occupies a perpendicular side of those containers: left/right on X-first, up/down on Y-first. Ordered `|Δorder|===1` and unordered peers share this score. Layout stacks along the side on the plane’s ordering axis. Former axis-buddy fixtures: `test_P0030_AxisAligned`, `test_P0030_AxisAlignedUnsure` (those diagrams use up/down, so they now exercise the neighbour rung). **Control:** `test_P0030_ContainerSameSide` | A third live group that must sit between A and B on the free axis still has nowhere to go once `A ∪ B` is indivisible. Three unordered ports on one side can glue a non-adjacent pair while the middle port remains. **Test:** n/a |
| `PERP_LINKED` | LAYER_ORDERING. A and B share a cross-axis directed link (mutual nearest single, or compatible multi). Either group must be in a live container. Former perp fixtures: `test_P0020_PerpSingleNeighbour`, `test_P0020_PerpAligned`, `test_P0020_PerpMultiNeighbour`, `test_P0020_PerpAlignedUnsure`. **Control:** `test_P0020_PerpSingleNeighbour` | A cross-axis merge can widen an endpoint order to a whole-compound order. **Test:** `test_P0020_PerpAlignedHiddenIntervening` |
| `CONTAINER_UNDIRECTED` | CONTAINER_ORDERING. A and B share an undirected link on a shared live container. Former undirected-link fixtures: `test_P0040_UndirectedSingleNeighbour`, `test_P0040_UndirectedAligned`. | An undirected link can shortcut `A < X < Y < B`. **Test:** n/a |
| `CONTAINER_NEIGHBOUR` | CONTAINER_ORDERING. Unlinked body-only contents on a shared live container: ordered `"body"` peers, body hubs/bare leaves, and ordinal body neighbours. **Control:** `test_P0050_ContainerNeighbourMidChain` | A and B can be ordinal neighbours even when `A < X < Y < B` requires X and Y between them. **Tests:** `test_P0050_ContainerNeighbourMidChain` |
| `CONTAINER_AXIS_SIDE` | CONTAINER_BOUNDS / ORDERING. Merge one construction-axis side to its content: left/right to body on X-first, up/down to body on Y-first. Completing a container is a lifecycle side-effect, not this score. Axis-side assembly waits while either group still has a same-side partner on a live container the pair shares, or on another live container whose side still has an outgoing directed axis link. **Control:** `test_P0060_ContainerSides` | Side assembly can still glue a whole side to the body while an intervening constraint remains. **Test:** n/a |
| `CONTAINER_PERP_SIDE` | CONTAINER_BOUNDS / ORDERING. Attach the perpendicular sides to each other or to the axis group: up/down on X-first, left/right on Y-first. Perpendicular-side assembly scores only when both ends have gathered all of their directed leavers on the shared live container. The score is the base plus the direction modifier in [`priorities.ts`](../priorities.ts). **Control:** `test_P0070_ContainerOtherSides` | A perpendicular side can join the body before the axis strip exists if this rung is allowed to win early. **Test:** n/a |
| `CONTAINER_SIDE_PERP_LINKS` | LAYER_ORDERING. Construction-axis same-side pair that still leaves a live group on a perpendicular side of a container that A or B also meets. Same-side layout still uses `LAYER_ORDERING`. **Control:** `test_P0020_PerpAligned` | The late score keeps the pair from stacking across a leftover perp-side group. **Test:** `test_P0020_PerpAlignedHiddenIntervening` |
| `AXIS_COMBINE` | Same-leaf X∪Y join after both planes finish. **Control:** `test_P0080_AxisCombine` | Combine assumes both twins already finished directed work. **Test:** n/a |
| `ILLEGAL_PRIORITY` | A and B get the last-resort score when the precheck finds conflicting directions or every rule defers. Unlike `INVALID_MERGE`, the [merge loop](../../generator/GeneratorGroupingStrategyImpl.ts) can still merge them. **Control:** `test_P1000_IllegalPriorityOppositeDirections` | If A and B see X in opposite directions, `A < X < B` blocks their merge. The pair can still reach the front of the queue after lower-scored options run out and merge around X. **Test:** `test_P1000_IllegalPriorityOppositeDirections` |
