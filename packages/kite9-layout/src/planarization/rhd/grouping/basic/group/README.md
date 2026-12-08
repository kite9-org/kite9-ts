# Groups

Binary-tree nodes for RHD grouping: leaves are diagram attachments; compounds merge two groups.

## `containerOrientations`

Every [`Group`](Group.ts) carries an **array** of incomplete-container roles (empty = none left):

```ts
type ContainerOrientationDirection = Direction | "body" | "mixed" | null;

containerOrientations: {
  container: Rectangular;
  direction: ContainerOrientationDirection;
  order: number | null;   // rank in same-direction bucket, or null if unordered/mixed
  total: number;          // live groups in that bucket
  count: number;          // leaves aggregated in this group for that bucket
}[]
```

| `direction` | Meaning |
|-------------|---------|
| `Direction` (L/R/U/D) | Port / `-dlN` / same-side compound facing that side |
| `"body"` | Ordered container content (layout from `getLayout()` only) |
| `"mixed"` | Joined differing roles on the same container |
| `null` | Undirected hub / unordered ownership of that container |
| *(no entry)* | Container complete or never owned |

**One entry per incomplete container.** Completed containers are stripped on compound build / promote. Generators use this array plus the reverse index `csi.contents`. Helpers live in [`container-orientation.ts`](container-orientation.ts).

### Leaf creation

| Site | Entry |
|------|--------|
| Container ports | `{ container, direction: port side, order: placement rank if known else null, count: 1 }` |
| `-dlN` directed ends | `{ container: element, direction: outward link dir, order: null, total: same-side peer count, count: 1 }` |
| Ordered body children (directed container layout) | `{ container, direction: "body", order: contents-walk rank, count: 1 }` |
| `-hub`, `-bareleaf`, `-und`, unordered | `{ container, direction: null, order: null, total: 1, count: 1 }` |

### Merging orientations / neighbour readiness

- **Same direction** (incl. both `"body"`): partners are **adjacent** (`|orderA − orderB| === 1`), not equal. Compound `order = min(...)`, `count` summed, then live bucket reindexed. Allowed while `count < total`.
- **Completion** via `ContainerCompletionGenerator` when **both** groups have `total === count` (null undirected is always `1/1`):
  - **Cross-kind** (side ↔ body ↔ null) → result `direction: "mixed"`.
  - **Opposite compass** (L↔R, U↔D) → `FIXED_ON_CREATION` polarity in `identifyGroupDirection`.
- Drop done containers.

## Compound layout set-points

When merging `a` and `b`, `identifyGroupDirection` decides:

**1. Groups share an incomplete container?**

**1.1. Yes — and `total === count` on both partners** (bucket-complete; null undirected is always `1/1`)

Use `direction` (and any directed internal edge) to pick **`FIXED_ON_CREATION`** where sides/link imply polarity (opposite sides, one-sided compass, directed edge, perpendicular → null FIXED). Cross-kind completion lands here → `"mixed"` facing as needed.

**1.2. Yes — but `total !== count`** (still building a bucket)

- **1.2.1. Body cells** (`"body"` × `"body"` adjacent) → read container **`getLayout()`**. If **`HORIZONTAL` or `VERTICAL`**, set **`AXIS_FORCED`**. Directed layouts (`LEFT`/`RIGHT`/`UP`/`DOWN`) order the body and set **`FIXED_ON_CREATION`** to that direction.
- **1.2.2. Side cells** (same compass side, ordered ports) → **`AXIS_FORCED`** H/V from the side.
- Cross-kind is **not** allowed in 1.2.

**2. Groups not in the same container**

- **2.1. Directed internal edge?** → layout from link dir → **`FIXED_ON_CREATION`**.
- **2.2. Otherwise** → **layout TBD** (buddy `alignedDirection` → `AXIS_FORCED`, else container axis if any, else unset).

`FIXED_ON_CREATION` is immutable (`setLayout` no-ops). `AXIS_FORCED` compounds stay open for compass polarity in placement.
