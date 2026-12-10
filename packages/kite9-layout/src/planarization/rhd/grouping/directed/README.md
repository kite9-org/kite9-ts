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

Compatible merges stay in one plane (or absorb `UNDIRECTED`). X_FIRST and Y_FIRST combine only when `completedDirectionalMerge` (on `AxisCombineMergeGenerator`) is true on **both** twins: no unincluded directed leavers on the group itself, and every **live** directed leaf in the immediate containers of those leaves (plus nested containers) is already in the compound’s leaf set (`C ⊆ A`). That X∪Y NON-LAYOUT merge is proposed by `AxisCombineMergeGenerator` at priority `AXIS_COMBINE` (80), after perp unsure, so directed/perp options drain first.

Container bookkeeping (`ContainerStateInfo`, liveness, promote) is also **per plane**: finishing X promotes only X-plane groups and can make the parent live on X while Y continues.

**Axis vs perpendicular:** for Y-first, axis work builds columns (U/D singles); perpendicular groups those columns (L/R). X-first swaps axes. Axis priorities favour single directed merges; perpendicular ones favour container completion.

## Strategy stack

**`AbstractDirectedGroupingStrategy`** — scorers, merge orchestration, directed leaf/compound creation, and X∪Y combine. Implements [`DirectedGroupingStrategy`](DirectedGroupingStrategy.ts). Heavier pieces live in [`helpers/`](helpers/):

| Helper | Role |
|--------|------|
| [`identifyCombinedGroupLayout.ts`](helpers/identifyCombinedGroupLayout.ts) | Layout set-points, shared-container / buddy axis, internal contradictions |
| [`containerLifecycle.ts`](helpers/containerLifecycle.ts) | Per-plane complete / start / promote / `updateContainers` |
| [`axisGroupRemoval.ts`](helpers/axisGroupRemoval.ts) | Keep-or-drop children after a directed merge; plane moves |
| [`mergeable.ts`](helpers/mergeable.ts) | Plane precheck + `scoreDirectedMergeOption` on `DirectedMergeOption`; `getWorkingGroup` |
| [`directedLeafCoverage.ts`](helpers/directedLeafCoverage.ts) | C⊆A directed-leaf coverage for X∪Y combine |

## Directed types

| Piece | Role |
|-------|------|
| [`DirectedLeafGroup`](group/DirectedLeafGroup.ts) / [`DirectedCompoundGroup`](group/DirectedCompoundGroup.ts) | Groups with MergePlane `DirectedGroupAxis` + `DirectedLinkManager`; parents via `Group.getParents()` |
| [`DirectedLinkManager`](group/DirectedLinkManager.ts) | Plane-filtered links; nearest-neighbour / container flags for generators |
| [`DirectedMergeState`](merge/DirectedMergeState.ts) | Per-plane CSI / liveness + directed-leaf indexes for C⊆A (extends `BasicMergeState`) |
| [`DirectedMergeOption`](merge/DirectedMergeOption.ts) | Extends basic `MergeOption` with `aligned*`, `overrideMergePlane`, metrics, rich `compareTo` (no `MergeType`) |
| [`ContainerMergeType`](merge/ContainerMergeType.ts) | `WITHIN_LIVE_CONTAINER` / `JOINING_EXTRA_CONTAINERS` / `NO_LIVE_CONTAINER` priority nudge |
| [`DirectedMergeScorer`](DirectedMergeScorer.ts) | Filter-in scorer (`score(mo, ms)` → number \| null; `minimumPossibleScore`) |

Orientation data (`containerOrientations[]`) is owned by [../basic/group/README.md](../basic/group/README.md); this package consumes it when setting layout.

## Compound layout set-points

When merging `a` and `b`, `identifyCombinedGroupLayout` decides:

**1. Groups share an incomplete container?**

**1.1. Yes — and `total === count` on both partners** (bucket-complete; null undirected is always `1/1`)

Use `direction` (and any directed internal edge) to pick **`FIXED_ON_CREATION`** where sides/link imply polarity (opposite sides, one-sided compass, directed edge, perpendicular → null FIXED). Cross-kind completion lands here → `"mixed"` facing as needed. Set **`aligned`** only when both children are layer-capable (leaves or already aligned) and any driving orientations are single-leaf buckets (`count === total === 1`); otherwise keep layout but unaligned.

**1.2. Yes — but `total !== count`** (still building a bucket)

- **1.2.1. Body cells** (`"body"` × `"body"` adjacent) → read container **`getLayout()`**. If **`HORIZONTAL` or `VERTICAL`**, set **`AXIS_FORCED`**. Directed layouts (`LEFT`/`RIGHT`/`UP`/`DOWN`) order the body and set **`FIXED_ON_CREATION`** to that direction.
- **1.2.2. Side cells** (same compass side, ordered ports) → **`AXIS_FORCED`** H/V from the side.
- Cross-kind is **not** allowed in 1.2.

**2. Groups not in the same container**

- **2.1. Directed internal edge?** → layout from link dir → **`FIXED_ON_CREATION`** (`aligned` via layer-capable children).
- **2.2. Otherwise** → **layout TBD** (buddy `alignedDirection` → `AXIS_FORCED` unaligned, else container axis if any with layer-capable gate, else unset).

`FIXED_ON_CREATION` is immutable (`setLayout` no-ops). `AXIS_FORCED` compounds stay open for compass polarity in placement. `aligned` means the compound can fuse into one diagram layer later.

## Related

- [../README.md](../README.md) — overall merge loop
- [../generator/README.md](../generator/README.md) — option proposers
- [./rules/README.md](./rules/README.md) — priority rules
- [../basic/group/README.md](../basic/group/README.md) — `containerOrientations` model
