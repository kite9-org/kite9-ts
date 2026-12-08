# Directed grouping

Axis-aware grouping: directed edges force merges into **X-first** or **Y-first** planes before the two sides combine. Leaf/compound types, link managers, merge state, and layout set-points for compounds live here.

Production entry: `GeneratorBasedGroupingStrategyImpl` extends [`AxisHandlingGroupingStrategy`](AxisHandlingGroupingStrategy.ts) → [`AbstractRuleBasedGroupingStrategy`](AbstractRuleBasedGroupingStrategy.ts). Generators/rules sit one level up; this package owns the axis machinery they score against.

## Merge planes

[`MergePlane`](MergePlane.ts) on each group’s [`DirectedGroupAxis`](group/DirectedGroupAxis.ts):

| Plane | Meaning |
|-------|---------|
| `UNKNOWN` | No committed axis (undirected / free) |
| `X_FIRST_MERGE` | Owns horizontal (L/R) completion |
| `Y_FIRST_MERGE` | Owns vertical (U/D) completion |

Compatible merges stay in one plane (or absorb `UNKNOWN`). X_FIRST and Y_FIRST never merge until each side finishes — no directed leavers on that plane **and**, for compounds larger than a directed pair, no unfinished compass sides that still have a live sibling on that container (`completedDirectionalMerge`); then they combine at a higher undirected level.

**Axis vs perpendicular:** for Y-first, axis work builds columns (U/D singles); perpendicular groups those columns (L/R). X-first swaps axes. Axis priorities favour single directed merges; perpendicular ones favour container completion.

## Strategy stack

**`AbstractRuleBasedGroupingStrategy`** — decade ladder for merge priorities (`AXIS_SINGLE_NEIGHBOUR` = 0 … `CONTAINER_NEIGHBOUR` = 110), plane compatibility via `DirectedGroupAxis.getMergePlane`, and `MergeScorer` min-score evaluation. See [../rules/README.md](../rules/README.md).

**`AxisHandlingGroupingStrategy`** — creates directed leaf/compound groups, runs `identifyGroupDirection` on each merge (layout + `aligned`), checks internal contradictions on directed links, and combines exhausted X/Y compounds.

## Directed types

| Piece | Role |
|-------|------|
| [`DirectedLeafGroup`](group/DirectedLeafGroup.ts) / [`DirectedCompoundGroup`](group/DirectedCompoundGroup.ts) | Groups with `DirectedGroupAxis` + `DirectedLinkManager` |
| [`DirectedLinkManager`](group/DirectedLinkManager.ts) | Plane-filtered links; nearest-neighbour / container flags for generators |
| [`DirectedMergeState`](merge/DirectedMergeState.ts) | Live-container merge typing; “no directed merge needed” shape index |
| [`ContainerMergeType`](ContainerMergeType.ts) | `WITHIN_LIVE_CONTAINER` / `JOINING_EXTRA_CONTAINERS` / `NO_LIVE_CONTAINER` priority nudge |
| [`MergeScorer`](MergeScorer.ts) | Filter-in scorer (`score` → number \| null; `minimumPossibleScore`) |

Orientation data (`containerOrientations[]`) is owned by [../basic/group/README.md](../basic/group/README.md); this package consumes it when setting layout.

## Compound layout set-points

When merging `a` and `b`, `identifyGroupDirection` decides:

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
- [../generators/README.md](../generators/README.md) — option proposers
- [../rules/README.md](../rules/README.md) — priority rules
- [../basic/group/README.md](../basic/group/README.md) — `containerOrientations` model
