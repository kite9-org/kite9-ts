# Groups

Binary-tree nodes for RHD grouping: leaves are diagram attachments; compounds merge two groups.

## `containerOrientations`

Every [`Group`](Group.ts) carries an **array** of incomplete-container roles (empty = none left):

```ts
type ContainerRole = Direction | "body";

containerOrientations: {
  container: Rectangular;
  roles: readonly ContainerRole[];  // sides and body this group still occupies
  order: number | null;             // rank in a single-role bucket, or null if unordered
  total: number;                    // live groups in that bucket
  count: number;                    // leaves aggregated in this group for that container
}[]
```

| Role | Meaning |
|------|---------|
| `Direction` (L/R/U/D) | Port / `-dlN` / same-side compound facing that side |
| `"body"` | Container content, including hubs, bare leaves, and promoted children |
| *(no entry)* | Container complete or never owned |

A compound that joins differing roles keeps the union, for example `{left, body}` after a left side joins the body. **One entry per incomplete container.** Completed containers are stripped on compound build / promote. Generators use this array plus the reverse index `csi.contents`. Helpers live in [`container-orientation.ts`](container-orientation.ts).

### Leaf creation

| Site | Entry |
|------|--------|
| Container ports | `{ container, roles: [port side], order: placement rank if known else null, count: 1 }` |
| `-dlN` directed ends | `{ container: element, roles: [outward link dir], order: null, total: same-side peer count, count: 1 }` |
| Ordered body children (directed container layout) | `{ container, roles: ["body"], order: contents-walk rank, count: 1 }` |
| `-hub`, `-bareleaf`, `-und`, unordered | `{ container, roles: ["body"], order: null, total: 1, count: 1 }` |

On compound build, [`mergeOrientations`](container-orientation.ts) unions still-incomplete entries (same role set → sum `count` / min `order`; differing sets → union of roles, `order` cleared).

## `setLayout` (compounds)

[`CompoundGroup.setLayout(layout, purpose)`](CompoundGroup.ts) writes layout and [`LayoutPurpose`](CompoundGroup.ts) together on a compound. Implementation: [`AbstractCompoundGroup`](AbstractCompoundGroup.ts).

| Argument | Meaning |
|----------|---------|
| `layout` | Compass polarity (`LEFT`/`RIGHT`/`UP`/`DOWN`), axis (`HORIZONTAL`/`VERTICAL`), or `null` (explicit non-layout) |
| `purpose` | Why grouping assigned the layout: `LAYERS`, `LAYER_ORDERING`, `CONTAINER_BOUNDS`, or `CONTAINER_ORDERING`. Axis-combine writes `null`. |

Purpose is sticky once grouping sets it. Compass polarity written by grouping stays closed. Axis-only H/V (and still-open null) may be filled later by placement without changing purpose. Purpose `LAYERS` means this compound fuses into one diagram layer: both children are layer-capable, and driving orientations are 1/1 when present. Opposite single-leaver sides that fuse are written as `LAYERS`. Merge-kind mapping: [../../directed/merge/priorities.ts](../../directed/merge/priorities.ts) and [../../directed/README.md](../../directed/README.md).
