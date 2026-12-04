# Groups

Binary-tree nodes for RHD grouping: leaves are diagram attachments; compounds merge two groups.

## `containerOrientation`

Every [`Group`](Group.ts) carries:

```ts
containerOrientation: { container: Rectangular; direction: Direction | null } | null
```

| Value | Meaning |
|-------|---------|
| `{ container, direction }` | Directed edge role on that container — port / `-dlN` / same-side compound |
| `{ container, direction: null }` | Undirected hub / body still owned by that container (`-und`, `-hub`, bareleaf, …) |
| `null` | No single container remains after merge |

Leaves get orientation at creation (`createLeafGroup`) from `connected.getContainer()` plus optional `side`. Compounds derive layout and orientation in `identifyGroupDirection` (flowchart below).

### Leaf creation

| Site | `containerOrientation` |
|------|------------------------|
| Container ports | `{ container, direction: port direction }` |
| `-dlN` directed ends | `{ container: element, direction: outward link dir }` |
| `-hub`, `-bareleaf`, `-und`, grid cells | `{ container, direction: null }` |

Id suffixes (`-dl1`, `-hub`, …) remain for logging; **`containerOrientation` drives kind-aware layout**.

## Compound layout set-points

When merging `a` and `b`, `identifyGroupDirection` decides in this order:

1. **Directed internal edge** → layout from the link direction (`FIXED_ON_CREATION`; clears orientation).
2. **Else**, if both sides have orientations on the **same container**, apply the matrix below (`sa` / `sb` = orientation directions; either may be null).
3. **Else** buddy axis / container axis (`AXIS_FORCED` H/V).

| Case | Layout | Set-point |
|------|--------|-----------|
| Directed internal edge | L/R/U/D | `FIXED_ON_CREATION` |
| Same-container opposite / one-sided | L/R/U/D | `FIXED_ON_CREATION` |
| Perpendicular / axis-combine null | null | `FIXED_ON_CREATION` |
| Same-side ports | H or V | `AXIS_FORCED` |
| Buddy / container axis | H or V | `AXIS_FORCED` |

`FIXED_ON_CREATION` is immutable (`setLayout` no-ops). `AXIS_FORCED` compounds stay open for compass polarity in placement.

```mermaid
flowchart TD
  start["identifyGroupDirection"] --> link{"Directed internal edge?"}
  link -->|yes| fromLink["Layout = link dir FIXED; orientation = null"]
  link -->|no| sameC{"Both orientations share a container?"}
  sameC -->|no| fallthrough["Buddy/container AXIS_FORCED; orientation = null"]
  sameC -->|yes| bothSet{"Both directions non-null?"}
  bothSet -->|yes| same{"sa === sb?"}
  same -->|yes| keep["H/V AXIS_FORCED; aligned=true; keep A's orientation"]
  same -->|no| opp{"Opposite on axis?"}
  opp -->|yes| sep["Layout = sb FIXED; aligned=false; orientation = null"]
  opp -->|no| perp["Layout = null FIXED; orientation = null"]
  bothSet -->|no| oneSet{"Exactly one direction set?"}
  oneSet -->|sb only| bOnly["Layout = sb FIXED; aligned=false; orientation = null"]
  oneSet -->|sa only| aOnly["Layout = reverse sa FIXED; aligned=false; orientation = null"]
  oneSet -->|neither| fallthrough
```
