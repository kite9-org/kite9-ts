# RHD group links (not edge routing)

Group-to-group adjacency and contradiction handling for planarization / merging.
Connection **routes** live in `@kite9/routes`.

| Piece | Role |
|-------|------|
| [`LinkManager`](LinkManager.ts) / `LinkDetail` | Per-group leaving links; implemented by `DirectedLinkManager` |
| [`ContradictionHandler`](ContradictionHandler.ts) / [`BasicContradictionHandler`](BasicContradictionHandler.ts) | Direction / container / port contradictions during leaf build and merge |
| [`OrderingTemporaryBiDirectional`](OrderingTemporaryBiDirectional.ts) | Temporary ordering edges from `GroupPhase` (container / grid / port order) |
