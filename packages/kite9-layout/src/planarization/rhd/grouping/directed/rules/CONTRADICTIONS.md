# Contradictions in a diagram

An input contradiction exists when no layout can satisfy the diagram's own constraints, even before any compound groups are made. An unsafe merge is different: the input admits a layout, but the proposed compound cannot occupy a rectangle without overlapping another group or breaking a previously satisfiable constraint. See [README.md](README.md#merge-priority-and-unsafe-merges) for unsafe merges.

`A`, `B`, and `X` name diagram elements unless stated otherwise. `A < B` means A must lie entirely to the left of B; a clockwise rotation gives the equivalent vertical case. `A → B` below means a link authored with `drawDirection="right"`. To keep that direction, the link must leave A on the right, enter B on the left, and run straight, so A and B need a common Y coordinate for the route. An undirected link does not impose those constraints.

Preview's `Contradictions` suite contains the fixtures below. Some older tests are skipped or check the whole layout rather than asserting the contradiction directly; they are examples of the input, not proof that the engine handles it correctly.

## Types of input contradiction

1. **Directed cycle on one axis.** `A → B`, `B → X`, and `X → A` demand `A < B < X < A`. The two-element case is two links requiring both `A < B` and `B < A`. At least one link must give up its direction. Test: `test_c06_02_DirectedCycle`.

2. **Incompatible straight links between the same endpoints.** A rightward link from A to B requires horizontal separation and a shared Y coordinate. A downward link between the same two rectangles requires vertical separation and a shared X coordinate. The two links cannot both stay straight, even though neither axis has an ordering cycle by itself. Test: `test_c06_03_ConflictingAxesBetweenSameEndpoints`.

3. **Link across the declared layout axis.** A and B are siblings in a `HORIZONTAL` container. The container calls for a row but a `DOWN` or `UP` link between them calls for a column. Kite9 treats such a link as incompatible with the container layout. Test: `test_c03_01_TwoGlyphsTwoArrows` (the two vertical links from the `eats` arrow to the glyphs).

4. **Link reverses a container's declared order.** A `DOWN` container lists A before B. A link from A to B that points up asks for the reverse order. The same conflict can arise through descendants: if X is inside A, an up link from X to B is still incompatible with all of A being above B. Test: `test_c02_03_BretsError` (the descendant case).

5. **Link conflicts with fixed grid cells.** A and B occupy fixed cells. A rightward link is impossible if B is in an earlier column or if their row spans don't intersect. A downward link similarly needs the correct row order and a common column. Tests: `test_c04_05_InternalConnectionContradiction1` (reversed column), `test_c04_01_IllegalDirectedConnections` and `test_c04_06_InternalConnectionContradiction2` (no perpendicular overlap), and `test_c04_02_IllegalDirectedConnections2` (both).

6. **Link asks for the wrong port face.** A has a right-facing port X. A directed link from X to B that points left cannot leave X straight on its authored side. The same conflict applies at the destination if a link needs to enter from a side its port does not face. Tests: `test_c01_01_ComplexArrivalSides` and `test_c01_02_DirectedPortSideContradiction` (both currently skipped).

7. **Two straight links compete for one port.** A has a right-facing port X with rightward links to two different glyphs B and Y. Both need the same straight ray from X. The nearer glyph blocks the farther one; bending or changing the attachment is necessary for at least one link. Test: `test_c01_03_ImpossibleDirectedLinks` (currently skipped).

8. **An outside detour is forced inside a container.** A and Z are inside B, but X is a sibling of B. `A → X → Z` forces `A < X < Z`, so X's horizontal span is inside B's. The straight A–X link also needs X to overlap A in Y, which puts X inside B's vertical span at that height. X would therefore overlap B despite being outside it. One leg must give up its direction or straightness. Test: [`test_c06_01_OutsideDetourThroughContainer`](../../../../../../kite9-preview/test/functional/contradictions/TestC06UnsafeMerges.spec.tsx).

9. **Link must cross a forbidden border.** A is outside B and X is inside B. A link from A to X must enter B somewhere, but B's `leaving` rule permits only outward crossings. More generally, if a straight route is forced through a border it may not cross, the link cannot keep its direction and route. Tests: `test_c06_04_EntryThroughLeavingOnlyBorder` directly isolates the forbidden entry; `test_c05_01_LeavingOnly` is an older, larger border-traversal fixture.

10. **All-to-all downward links are nonplanar.** A, B and C each link down to all of X, Y and Z. The nine links form `K₃,₃`, which cannot be drawn without crossings even if bends are allowed. Nine straight downward links would be parallel, so they cannot all fit without overlapping a link or an unrelated glyph. The contradiction exists before grouping. Test: [`test_c06_06_AllToAllDownLinks`](../../../../../../kite9-preview/test/functional/contradictions/TestC06UnsafeMerges.spec.tsx).

## Why the old P1 diagram belongs here

`test_P01_AxisAlignedMustKeepGlyphBelowHub` is now `test_c06_01_OutsideDetourThroughContainer`. Its container B is `column`, with Z, H and A in that order. The conflict needs only `A → X → Z` and the containment; `H → A` pointing down and `A → Y` to the right are not part of the proof.

In the recorded run, a Y-first same-side merge joined `A--dl3` and `A--dl1`; another leaf of A ended up above H. Rejecting that merge restored the column order in a diagnostic run, but it could not make both legs of the outside detour straight. The moved test checks that at least one of those legs is flagged and keeps the H-before-A assertion as a known failure in how the engine handles this input. It isn't evidence that P1 introduces a contradiction into a consistent diagram.
