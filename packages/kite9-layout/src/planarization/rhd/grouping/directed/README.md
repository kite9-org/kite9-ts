# Directed grouping

Axis-aware grouping: directed edges force merges into **X-first** or **Y-first** planes before the two sides combine. Leaf/compound types, link managers, merge state, and layout purpose for compounds live here.

Production entry: `GeneratorGroupingStrategyImpl` extends [`AbstractDirectedGroupingStrategy`](AbstractDirectedGroupingStrategy.ts) (implements [`DirectedGroupingStrategy`](DirectedGroupingStrategy.ts)). Generators/rules sit one level up; this package owns the axis machinery they score against.

## Merge planes

[`MergePlane`](merge/MergePlane.ts) on each directed group’s [`DirectedGroupAxis`](group/DirectedGroupAxis.ts) (MergePlane state only; H/V parents and `live` are on `Group`):

| Plane | Meaning |
|-------|---------|
| `UNDIRECTED` | No committed axis (undirected / free) |
| `X_FIRST_MERGE` | Owns horizontal (L/R) completion |
| `Y_FIRST_MERGE` | Owns vertical (U/D) completion |

Compatible merges stay in one plane (or absorb `UNDIRECTED`). X_FIRST and Y_FIRST combine only when `isAxisCombineReady` is true on **both** twins: (1) no directed leavers leaving the compound, and (2) every other **compass-side** peer on any side container touched by its leaves is already in the compound. Body contents of those containers are not required. Proposed by `AxisCombineMergeGenerator` at priority `AXIS_COMBINE` (see [`merge/priorities.ts`](merge/priorities.ts)), after live-container work.

Container bookkeeping uses a **mode discriminant** on [`DirectedMergeState`](merge/DirectedMergeState.ts): each container is either **`UNDIRECTED`** (one CSI) or **`XY`** (`x` + `y` CSIs) — never mixed. Transitions only via `switchContainerMode` in [`containerLifecycle.ts`](helpers/containerLifecycle.ts). Entering XY dual-lists remaining undirected groups onto both X and Y (state stays `UNDIRECTED` until first axis merge). Finishing X still promotes only X-plane groups; Y continues independently while mode stays XY.

**Axis vs perpendicular vs live-container:** for Y-first, LAYERS builds columns (U/D singles), fuses same-side left/right ports, and spans empty opposite sides; LAYER_ORDERING then uses construction-axis same-side stacks and cross-axis directed links; remaining live-container work continues with undirected links, then contents, then axis sides, then the perpendicular sides. X-first swaps axes.

## Strategy stack

**`AbstractDirectedGroupingStrategy`** — scorers, merge orchestration, directed leaf/compound creation, and X∪Y combine. Implements [`DirectedGroupingStrategy`](DirectedGroupingStrategy.ts). Heavier pieces live in [`helpers/`](helpers/):

| Helper | Role |
|--------|------|
| [`identifyCombinedGroupLayout.ts`](helpers/identifyCombinedGroupLayout.ts) | Sets layout and `LayoutPurpose` from the four grouping purposes and the merge plane |
| [`containerLifecycle.ts`](helpers/containerLifecycle.ts) | Mode switch / per-plane complete / start / promote / `updateContainers` |
| [`axisGroupRemoval.ts`](helpers/axisGroupRemoval.ts) | Keep-or-drop children after a directed merge; plane moves |
| [`mergeable.ts`](helpers/mergeable.ts) | Plane precheck + `scoreDirectedMergeOption` on `DirectedMergeOption`; `getWorkingGroup` |
| [`axisCombineReady.ts`](helpers/axisCombineReady.ts) | `isAxisCombineReady` — leavers + side-peer closure for X∪Y |

## Directed types

| Piece | Role |
|-------|------|
| [`DirectedLeafGroup`](group/DirectedLeafGroup.ts) / [`DirectedCompoundGroup`](group/DirectedCompoundGroup.ts) | Groups with MergePlane `DirectedGroupAxis` + `DirectedLinkManager`; parents via `Group.getParents()` |
| [`DirectedLinkManager`](group/DirectedLinkManager.ts) | Plane-filtered links; nearest-neighbour / container flags for generators |
| [`DirectedMergeState`](merge/DirectedMergeState.ts) | Mode-discriminated CSI (`UNDIRECTED` \| `XY`) / liveness, `getCommonLiveContainers`, role buckets, side-peer indexes for `isAxisCombineReady` |
| [`DirectedMergeOption`](merge/DirectedMergeOption.ts) | Extends basic `MergeOption` with `overrideMergePlane`, metrics, rich `compareTo` (no `MergeType`) |
| [`DirectedMergeScorer`](DirectedMergeScorer.ts) | Filter-in scorer (`score(mo, ms)` → number \| null; `minimumPossibleScore`) |

Orientation data (`containerOrientations[]`) is owned by [../basic/group/README.md](../basic/group/README.md); this package consumes it when setting layout. CSI role buckets mirror those orientations for live contents.

## Compound layout purpose

Always run `mergeOrientations` first, keeping entries for containers still incomplete on the compound’s plane.

**Axis combine** (`overrideMergePlane` UNDIRECTED) sets null layout and no purpose.

**LAYERS — axis merge.** A↔B has an along-axis directed link. Layout follows that link: Y-first → `UP`/`DOWN`, X-first → `LEFT`/`RIGHT`. Purpose is `LAYERS` when both children are layer-capable; otherwise `LAYER_ORDERING`. No container facing is cleared.

**LAYERS — construction-axis neighbours.** Same-side neighbours along the construction axis fuse into one layer when both children are layer-capable. Layout uses the construction axis so placement joins that rank: X-first up/down → `HORIZONTAL`, Y-first left/right → `VERTICAL`. Opposite construction-axis sides with an empty body span the container on the construction axis. If either child cannot fuse, purpose is `LAYER_ORDERING`.

**LAYER_ORDERING — construction-axis same-side and perpendicular merge.** Cross-axis directed links stay on the plane’s ordering axis: X-first → `VERTICAL` / `UP`/`DOWN`, Y-first → `HORIZONTAL` / `LEFT`/`RIGHT`. Construction-axis same-side stacks use the ordering axis so the ports share a rank: X-first left/right → `VERTICAL`, Y-first up/down → `HORIZONTAL`.

**Live-container merge.** Use the common live container from `getCommonLiveContainers`. If several live containers agree, use that layout; if they demand opposite polarities on the same axis, throw. Purpose follows the winning merge kind in [`merge/priorities.ts`](merge/priorities.ts). A sides merge is `CONTAINER_BOUNDS` only when the two ends belong to different containers; if both ends share a container, purpose is `CONTAINER_ORDERING`. Layout must stay on the axis that purpose owns for the merge plane:

| Type | Purpose | Layout |
|------|---------|--------|
| Construction-axis same-side neighbours | `LAYERS` when both children are layer-capable, else `LAYER_ORDERING` | Construction axis (`X_FIRST` → `HORIZONTAL`, `Y_FIRST` → `VERTICAL`) so up/down share a row and left/right share a column. |
| Opposite construction-axis sides | `LAYERS` when both children are layer-capable, else `LAYER_ORDERING` | Construction axis spanning the container. Port polarity is kept when both sides are single compass roles. |
| Construction-axis same-side stack | `LAYER_ORDERING` | Plane ordering axis (`X_FIRST` → `VERTICAL`, `Y_FIRST` → `HORIZONTAL`) so the side shares a rank. |
| Undirected link | `CONTAINER_ORDERING` | Plane ordering axis, left open for crossing scores |
| Ordered body / contents | `CONTAINER_ORDERING` | `container.getLayout()` when set, else the plane ordering axis |
| Axis side to content | `LAYERS` when opposite single-leaver sides fuse; otherwise `CONTAINER_BOUNDS` if the ends are in different containers, else `CONTAINER_ORDERING` | Construction axis (`X_FIRST` → left/right, `Y_FIRST` → up/down). Port polarity is kept only when it lies on that axis. |
| Perpendicular sides | `LAYERS` when opposite single-leaver sides fuse; otherwise `CONTAINER_BOUNDS` if the ends are in different containers, else `CONTAINER_ORDERING` | Ordering axis (`X_FIRST` → up/down, `Y_FIRST` → left/right). Port polarity is kept only when it lies on that axis. |

X-first constructs left/right layers, then orders on up/down. Y-first constructs up/down layers, then orders on left/right. Axis-side bounds finish the construction-axis extents; perpendicular-side bounds set the remaining extents.

Closed compass polarity from grouping is immutable (`setLayout` no-ops). Axis-only H/V compounds stay open for compass polarity in placement. Purpose `LAYERS` means the compound fuses into one diagram layer. A later compound is layer-capable when its purpose is `LAYERS`.

When two `UNDIRECTED` groups merge with no directed A↔B link, the compound plane may commit from the container role pair: L/R same-side → X-first; U/D same-side → Y-first; ordered body follows the container layout axis.

## Related

- [../README.md](../README.md) — overall merge loop
- [../generator/README.md](../generator/README.md) — option proposers
- [./rules/README.md](./rules/README.md) — priority rules
- [../basic/group/README.md](../basic/group/README.md) — `containerOrientations` model
