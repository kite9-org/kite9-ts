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

Compatible merges stay in one plane (or absorb `UNDIRECTED`). X_FIRST and Y_FIRST combine only when `isAxisCombineReady` is true on **both** twins: (1) no directed leavers leaving the compound, and (2) every other **compass-side** peer on any side container touched by its leaves is already in the compound. Body contents of those containers are not required. Proposed by `AxisCombineMergeGenerator` at priority `AXIS_COMBINE` (see [`merge/priorities.ts`](merge/priorities.ts)), after perp unsure.

Container bookkeeping uses a **mode discriminant** on [`DirectedMergeState`](merge/DirectedMergeState.ts): each container is either **`UNDIRECTED`** (one CSI) or **`XY`** (`x` + `y` CSIs) — never mixed. Transitions only via `switchContainerMode` in [`containerLifecycle.ts`](helpers/containerLifecycle.ts). Entering XY dual-lists remaining undirected groups onto both X and Y (state stays `UNDIRECTED` until first axis merge). Finishing X still promotes only X-plane groups; Y continues independently while mode stays XY.

**Axis vs perpendicular:** for Y-first, axis work builds columns (U/D singles); perpendicular groups those columns (L/R). X-first swaps axes. Axis priorities favour single directed merges; perpendicular ones favour container completion.

## Strategy stack

**`AbstractDirectedGroupingStrategy`** — scorers, merge orchestration, directed leaf/compound creation, and X∪Y combine. Implements [`DirectedGroupingStrategy`](DirectedGroupingStrategy.ts). Heavier pieces live in [`helpers/`](helpers/):

| Helper | Role |
|--------|------|
| [`identifyCombinedGroupLayout.ts`](helpers/identifyCombinedGroupLayout.ts) | CandidateLayout pipeline (DL/CL, CL-trumps-DL, axis preference) |
| [`containerLifecycle.ts`](helpers/containerLifecycle.ts) | Mode switch / per-plane complete / start / promote / `updateContainers` |
| [`axisGroupRemoval.ts`](helpers/axisGroupRemoval.ts) | Keep-or-drop children after a directed merge; plane moves |
| [`mergeable.ts`](helpers/mergeable.ts) | Plane precheck + `scoreDirectedMergeOption` on `DirectedMergeOption`; `getWorkingGroup` |
| [`axisCombineReady.ts`](helpers/axisCombineReady.ts) | `isAxisCombineReady` — leavers + side-peer closure for X∪Y |

## Directed types

| Piece | Role |
|-------|------|
| [`DirectedLeafGroup`](group/DirectedLeafGroup.ts) / [`DirectedCompoundGroup`](group/DirectedCompoundGroup.ts) | Groups with MergePlane `DirectedGroupAxis` + `DirectedLinkManager`; parents via `Group.getParents()` |
| [`DirectedLinkManager`](group/DirectedLinkManager.ts) | Plane-filtered links; nearest-neighbour / container flags for generators |
| [`DirectedMergeState`](merge/DirectedMergeState.ts) | Mode-discriminated CSI (`UNDIRECTED` \| `XY`) / liveness + side-peer indexes for `isAxisCombineReady` |
| [`DirectedMergeOption`](merge/DirectedMergeOption.ts) | Extends basic `MergeOption` with `aligned*`, `overrideMergePlane`, metrics, rich `compareTo` (no `MergeType`) |
| [`ContainerMergeType`](merge/ContainerMergeType.ts) | `WITHIN_LIVE_CONTAINER` / `JOINING_EXTRA_CONTAINERS` / `NO_LIVE_CONTAINER` priority nudge |
| [`DirectedMergeScorer`](DirectedMergeScorer.ts) | Filter-in scorer (`score(mo, ms)` → number \| null; `minimumPossibleScore`) |

Orientation data (`containerOrientations[]`) is owned by [../basic/group/README.md](../basic/group/README.md); this package consumes it when setting layout.

## Compound layout set-points

When merging `a` and `b` (except axis-combine → `null` FIXED), `identifyCombinedGroupLayout` builds **CandidateLayout**s then resolves:

1. **Leaves** of `a` and of `b`.
2. **DL** — directed leaf↔leaf links across the cut → link candidates (`FIXED_ON_CREATION`, `aligned` via layer-capable children).
3. **CL** — containers shared by both leaf sets; orientations on `a`/`b` for each → container candidates:
   - same compass side → `AXIS_FORCED` H/V
   - opposite compass → `FIXED_ON_CREATION` polarity (toward b)
   - adjacent L-shape → plane-relevant side (Y→U/D, X→L/R; reverse if on a), `FIXED`, **not** aligned
   - body×body → container `getLayout()`
   - one-sided compass × null → existing one-sided polarity
   - mixed/body × compass → `FIXED_ON_CREATION` polarity from the compass side (reverse if that side is on a), **not** aligned
4. **CL trumps DL** — if a container candidate disagrees with a link candidate, `setContradicting` on that link and drop it.
5. **Axis preference** — Y-first keeps U/D (and VERTICAL); X-first keeps L/R (and HORIZONTAL).
6. **CL clash** — opposite container polarities on the same axis → `LogicException`.
7. **Apply** survivors (`aligned` only if all agree); `clearFacing` when a winning CL consumed sides.

If no candidate wins: buddy `alignedDirection` → `AXIS_FORCED` unaligned, else live shared-container axis.

`FIXED_ON_CREATION` is immutable (`setLayout` no-ops). `AXIS_FORCED` compounds stay open for compass polarity in placement. `aligned` means the compound can fuse into one diagram layer later.

## Related

- [../README.md](../README.md) — overall merge loop
- [../generator/README.md](../generator/README.md) — option proposers
- [./rules/README.md](./rules/README.md) — priority rules
- [../basic/group/README.md](../basic/group/README.md) — `containerOrientations` model
