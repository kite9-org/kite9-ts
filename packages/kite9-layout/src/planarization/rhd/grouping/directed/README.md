# Directed grouping

Axis-aware grouping: directed edges force merges into **X-first** or **Y-first** planes before the two sides combine. Leaf/compound types, link managers, merge state, and layout set-points for compounds live here.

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

**Axis vs perpendicular vs live-container:** for Y-first, stage 1 builds columns (U/D singles); stage 2 groups those columns with cross-axis directed links; stage 3 continues with same-side stacks, then undirected links, then contents, then sides. X-first swaps axes.

## Strategy stack

**`AbstractDirectedGroupingStrategy`** — scorers, merge orchestration, directed leaf/compound creation, and X∪Y combine. Implements [`DirectedGroupingStrategy`](DirectedGroupingStrategy.ts). Heavier pieces live in [`helpers/`](helpers/):

| Helper | Role |
|--------|------|
| [`identifyCombinedGroupLayout.ts`](helpers/identifyCombinedGroupLayout.ts) | Stage-1 along-axis link layout, stage-2 cross-axis link layout, and the stage-3 live-container type table |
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

## Compound layout set-points

Always run `mergeOrientations` first, keeping entries for containers still incomplete on the compound’s plane.

**Axis combine** (`overrideMergePlane` UNDIRECTED) sets null `FIXED_ON_CREATION`.

**Stage 1 — axis merge.** A↔B has an along-axis directed link. Layout follows that link: Y-first → `UP`/`DOWN`, X-first → `LEFT`/`RIGHT`. `FIXED_ON_CREATION`. `aligned` only when both children are layer-capable. No container facing is cleared.

**Stage 2 — perpendicular merge.** `aligned` is always false. A cross-axis directed link keeps the link polarity (`FIXED_ON_CREATION`).

**Stage 3 — live-container merge.** `aligned` is always false. Use the common live container from `getCommonLiveContainers`. If several live containers agree, use that layout; if they demand opposite polarities on the same axis, throw. Then:

| Type | Layout |
|------|--------|
| Same-side stack | Axis perpendicular to the side (`LEFT`/`RIGHT` → `VERTICAL`, `UP`/`DOWN` → `HORIZONTAL`). `AXIS_FORCED`. Facing stays until the side later joins the body. |
| Undirected link | Opposite axis of the plane, `AXIS_FORCED` |
| Ordered body | `container.getLayout()` — compass `FIXED_ON_CREATION`, H/V `AXIS_FORCED` |
| Undirected contents | Container layout if set, else opposite-axis `AXIS_FORCED` |
| Opposite sides | Place A toward B along B’s side. `FIXED_ON_CREATION`, facing cleared |
| Adjacent L-shape | Plane-relevant side (Y-first U/D; X-first L/R); reverse if that side is on A. `FIXED`, facing cleared |
| Side ↔ body / null / mixed remainder | Polarity follows the compass port, toward the remainder. `FIXED`, facing cleared |
| Mixed × mixed, no remaining compass side | Residual contents layout |

Y-first opposite axis means horizontal. X-first opposite axis means vertical. Same-side and ordered-body keep the stack/container axis even when that axis matches the plane.

`FIXED_ON_CREATION` is immutable (`setLayout` no-ops). `AXIS_FORCED` compounds stay open for compass polarity in placement. `aligned` means the compound can fuse into one diagram layer later.

When two `UNDIRECTED` groups merge with no directed A↔B link, the compound plane may commit from the container role pair: L/R same-side → Y-first; U/D same-side → X-first; ordered body follows the container layout axis.

## Related

- [../README.md](../README.md) — overall merge loop
- [../generator/README.md](../generator/README.md) — option proposers
- [./rules/README.md](./rules/README.md) — priority rules
- [../basic/group/README.md](../basic/group/README.md) — `containerOrientations` model
