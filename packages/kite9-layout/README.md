# `@kite9/layout`

**RHD** (*Recursive Hierarchical Diagram*) planarization: turns a diagram into a binary group hierarchy, then places those groups in relative 2D space using directed adjacency.

`layout(diagram, sizer)` runs RHD then emits flattened paint [`LayoutData`](../kite9-model/src/layout.ts) (no `routes`). Measuring is [`@kite9/size`](../kite9-size); connection paint goes through [`@kite9/routes`](../kite9-routes) then [`applyLayout`](../kite9-templating). Use `layoutRhd` when you need the intermediate grouping / unit-square positions (e.g. debug PNG).

```ts
import { layout, layoutRhd, type Layout, type LayoutResult } from "@kite9/layout";

const place: Layout = layout;
const data = layout(diagram, sizer);

const { grouping, routable }: LayoutResult = layoutRhd(diagram);
```

## Pipeline

```mermaid
flowchart TD
  diagram[Diagram model]
  leaves[buildInitialGroups]
  merge[group merge loop]
  top[Single top CompoundGroup]
  place[DirectionLayoutStrategy]
  result["LayoutResult grouping + routable"]

  diagram --> leaves
  leaves --> merge
  merge --> top
  top --> place
  place --> result
```

`layoutRhd(diagram)` in [`src/layout.ts`](src/layout.ts) (also used by `layout`):

1. **Leaf construction** — `GeneratorBasedGroupingStrategyImpl.buildInitialGroups()` walks the diagram and creates `LeafGroup`s plus temporary ordering links where needed.
2. **Grouping** — `strategy.group()` repeatedly merges the best legal pair until one live group remains.
3. **Invariant** — exactly one top group, else `LogicException`.
4. **Placement** — `DirectionLayoutStrategy` places compounds top-down via `MostNetworkedFirstLayoutQueue`, writing bounds into `PositionRoutableHandler2D`.

Historical Kotlin did the same grouping + placement, then compaction. Compaction is retired here; paint goes through grid/routes instead.

## Phase 1 — Leaf groups

[`GroupPhase`](src/planarization/rhd/GroupPhase.ts) builds the starting set of groups from the element tree.

| Container layout | What happens |
| --- | --- |
| `GRID` | [`gridContentsFromPositions`](src/planarization/rhd/grid-contents.ts) builds a dense cell matrix from CSS `grid-column` / `grid-row`. Each cell gets a hub leaf; neighbours are linked with temporary `RIGHT` / `DOWN` edges. |
| `LEFT` / `RIGHT` / `UP` / `DOWN` | Children are chained in order with temporary directed links so sequence survives into merges. |
| Other / null | Recurse contents; no temporary ordering chain. |

Connections get dedicated leaf ends (directed and undirected) wired through `linkEndMap`. Linkable ends are [`GroupLinkNode`](../kite9-model/src/elements.ts)s:

```mermaid
flowchart TB
  Connected["Connected"]
  GroupLinkNode["GroupLinkNode"]
  Port["Port"]
  ConnectedGroupLinkNode["ConnectedGroupLinkNode"]

  Connected --> GroupLinkNode
  GroupLinkNode --> Port
  GroupLinkNode --> ConnectedGroupLinkNode
```

- **`Port`** — real model edge endpoints (declared `extends GroupLinkNode` in `@kite9/model`)
- **`ConnectedGroupLinkNode`** — temporary hubs on a glyph/container so connections and layout order have a leaf to attach to. Suffixes (id = `{ownerId}{suffix}`):

| Suffix | When created | Role |
| --- | --- | --- |
| `-dl1`, `-dl2`, … | Element has directed links | One hub per directed “slot” (count = max of H-directed and V-directed link counts). Each hub owns one H link and/or one V link via `linkEndMap`. |
| `-und` | Element has undirected links | Single shared hub for all undirected connections on that element. |
| `-bareleaf` | Element has no connections | Placeholder leaf so an unconnected rectangular still occupies space in the group tree. No real connections attach (`linkEndMap` unused); sibling `LEFT`/`RIGHT`/`UP`/`DOWN` ordering temporaries may still `sortLink` to it. |
| `-hub` | Child needs a leaf for `LEFT`/`RIGHT`/`UP`/`DOWN` container ordering but none was created yet | Stand-in leaf so temporary ordering edges can chain siblings. |
| `-grid-(x, y)` | Parent has `GRID` layout | One hub per grid cell (with `[x,y]`). Empty cells use `placeholder: true` (gaps, not paint). Neighbours get temporary `RIGHT` / `DOWN` links. |

`LeafGroup.connected` is always a `GroupLinkNode`.

`BasicContradictionHandler` resolves conflicting directions (prefer ordering temporaries, then rank) and marks illegal container/port situations rather than aborting the whole run.

## Phase 2 — Merging into a hierarchy

Merges produce a **binary tree** of `CompoundGroup`s (`a` + `b`). The strategy generates as few candidates as possible: try generators in priority order, stop when one produces a legal option, apply merges from that generator, repeat.

**Generators** (high → low priority), under [`grouping/generators/`](src/planarization/rhd/grouping/generators/):

- Axis: single neighbour → aligned → multi-neighbour
- Container undirected: linked → aligned → neighbour
- Perpendicular: aligned → directed

**Priority rules** score whether a directed merge is allowed (`NeighbourDirectedPriorityRule`, `AlignedDirectedPriorityRule`, `UndirectedPriorityRule`).

**Axes** (`MergePlane` / `DirectedGroupAxis`): groups often merge **X-first** or **Y-first** separately (building rows vs columns). After one axis is exhausted, the other continues; when both complete, the X-first and Y-first compounds are joined into an undirected top compound.

Illegal merges get priority ≥ 1000; they may still be taken under desperation logging but are treated as errors in the log.

## Phase 3 — Directional placement

[`DirectionLayoutStrategy`](src/planarization/rhd/layout/DirectionLayoutStrategy.ts) walks the compound tree top-down:

1. Offer the top group to [`MostNetworkedFirstLayoutQueue`](src/planarization/rhd/layout/MostNetworkedFirstLayoutQueue.ts) (prefer groups linked to more already-placed neighbours, then larger size).
2. For each compound, try placement approaches (hinted layout, reverse, rotate) via [`DirectionPlacementApproach`](src/planarization/rhd/layout/DirectionPlacementApproach.ts).
3. Cost comes from an **exit matrix** (how connections leave each side) plus distance — pick the cheapest, commit, offer children.

[`PositionRoutableHandler2D`](src/planarization/rhd/position/PositionRoutableHandler2D.ts) stores temporary trial bounds while scoring and final `placedx` / `placedy` bounds for groups (and leaf connected elements). Positions are relative subdivisions of the plane (right/down progression), not CSS pixels.

## Main abstractions

| Abstraction | Role |
| --- | --- |
| `LeafGroup` | Atomic group around a linkable end / hub |
| `CompoundGroup` | Binary merge of two groups |
| `GroupResult` / merge state | Live groups, container completeness, merge option queue |
| `MergeOption` | Candidate pair + priority for the PQ |
| `MergeGenerator` | Proposes merges from a seed group |
| `PriorityRule` | Scores directed-merge legality |
| `MergePlane` | `X_FIRST` / `Y_FIRST` / `UNKNOWN` compatibility |
| `DirectedGroupAxis` | Per-group axis state during directed merging |
| `ContradictionHandler` | Direction / containment conflict resolution |
| `DirectionLayoutStrategy` | Top-down compass placement |
| `PositionRoutableHandler2D` | Relative 2D bounds after placement |

## Source map

```
src/
  layout.ts                 # public entry
  planarization/rhd/
    GroupPhase.ts           # leaf construction
    grid-contents.ts        # CSS-grid → cell matrix
    grouping/               # merge strategies, generators, rules
    links/                  # contradictions, temporaries, link managers
    layout/                 # placement strategies + exit matrix
    position/               # PositionRoutableHandler2D + routing info
  factory/                  # temporaries for empty grid cells
```

## Tests

Unit tests only in this package. Functional Playwright suites (display / layout / grid / thorough / performance) live in [`@kite9/preview`](../kite9-preview/test/functional/).

```bash
pnpm --filter @kite9/layout test                 # vitest
pnpm --filter @kite9/preview test:functional     # display + layout
pnpm --filter @kite9/preview test:results
```
