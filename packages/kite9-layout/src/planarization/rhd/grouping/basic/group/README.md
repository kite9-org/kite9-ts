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

## Compound ON_CREATION layout

When merging `a` and `b`, `identifyGroupDirection` decides in this order:

1. **Directed internal edge** → layout from the link direction (absolute; clears orientation).
2. **Else**, if both sides have orientations on the **same container**, apply the matrix below (`sa` / `sb` = orientation directions; either may be null).
3. **Else** buddy axis / container axis.

```mermaid
flowchart TD
  start["identifyGroupDirection"] --> link{"Directed internal edge?"}
  link -->|yes| fromLink["Layout = link direction; orientation = null"]
  link -->|no| sameC{"Both orientations share a container?"}
  sameC -->|no| fallthrough["Buddy / container; orientation = null"]
  sameC -->|yes| bothSet{"Both directions non-null?"}
  bothSet -->|yes| same{"sa === sb?"}
  same -->|yes| keep["H if U/D, V if L/R; aligned=true; keep A's orientation"]
  same -->|no| opp{"Opposite on axis?"}
  opp -->|yes| sep["Layout = sb (= reverse sa); aligned=false; orientation = null"]
  opp -->|no| perp["Layout = null ON_CREATION; orientation = null"]
  bothSet -->|no| oneSet{"Exactly one direction set?"}
  oneSet -->|sb only| bOnly["Layout = sb; aligned=false; orientation = null"]
  oneSet -->|sa only| aOnly["Layout = reverse sa; aligned=false; orientation = null"]
  oneSet -->|neither| fallthrough
```
