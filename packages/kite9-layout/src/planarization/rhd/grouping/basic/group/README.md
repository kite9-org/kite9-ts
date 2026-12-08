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

On compound build, [`mergeOrientations`](container-orientation.ts) unions still-incomplete entries (same direction → sum `count` / min `order`; differing kinds → `"mixed"`); completed containers are dropped. Neighbour readiness and bucket completion are generator concerns — see [../../generators/README.md](../../generators/README.md) (`ContainerDirected`, `ContainerCompletion`).

## `setLayout` (compounds)

[`CompoundGroup.setLayout(layout, setPoint, aligned)`](CompoundGroup.ts) writes three fields together on a compound. Implementation: [`AbstractCompoundGroup`](AbstractCompoundGroup.ts).

| Argument | Meaning |
|----------|---------|
| `layout` | Compass polarity (`LEFT`/`RIGHT`/`UP`/`DOWN`), axis (`HORIZONTAL`/`VERTICAL`), or `null` (explicit non-layout) |
| `setPoint` | How firmly that decision was made — see below |
| `aligned` | Whether this compound can fuse into a single diagram layer later |

**`LayoutSetPoint`**

| Value | Behaviour |
|-------|-----------|
| `FIXED_ON_CREATION` | Immutable. Once set, further `setLayout` calls no-op. Used for polarity (or null FIXED) decided at merge time. |
| `AXIS_FORCED` | H/V axis only; compass polarity chosen later in placement. Overwritable until FIXED. |
| `PLACEMENT_APPROACH` | Layout deferred / chosen during placement. |

**`aligned`** is independent of polarity: a compound can be `down` with `aligned=false`. True only when both children are layer-capable (and driving orientations are 1/1 when present) — decided in [../../directed/README.md](../../directed/README.md).
