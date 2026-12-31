import { expect, test } from "@playwright/test";
import { checkLayout } from "../helpers/check-layout.js";
import { link } from "../helpers/link.js";
import { expectDirectedPlacements, placementBounds } from "../helpers/placement-bounds.js";

// Assert which link constraints are relaxed, independently of placement
// quality after that relaxation. Keep the other layout checks enabled.
const checks = { checkOcclusion: false };

checkLayout(
  "test_c06_01_OutsideDetourThroughContainer",
  <kite9-diagram id="dia">
    <kite9-container id="column" layout="down">
      <kite9-glyph id="Z" label="Z" />
      <kite9-glyph id="H" label="H" />
      <kite9-glyph id="A" label="A" />
    </kite9-container>
    <kite9-glyph id="Y" label="Y" />
    <kite9-glyph id="X" label="X" />
    {link("ha", "H", "A", { drawDirection: "down" })}
    {link("ay", "A", "Y", { drawDirection: "right" })}
    {link("ax", "A", "X", { drawDirection: "right" })}
    {link("xz", "X", "Z", { drawDirection: "right" })}
  </kite9-diagram>,
  {
    checks: { ...checks, checkLayout: false },
    assertRun({ layout, positions }) {
      expect(
        layout.contradictions.ax ?? layout.contradictions.xz,
        "at least one leg of the outside detour must be contradicted",
      ).toBeDefined();

      expect(positions, "RHD leaf positions").toBeDefined();
      const hub = positions!.leaves.filter((leaf) => leaf.containerId === "H");
      const a = positions!.leaves.filter((leaf) => leaf.containerId === "A");
      expect(hub, "attachment leaves of H").toHaveLength(1);
      expect(a, "attachment leaves of A").toHaveLength(3);

      // The impossible links can be relaxed without giving up the authored column order.
      test.fail(true, "Resolving the outside detour also breaks the column's H-before-A order");
      expect(Math.min(...a.map((leaf) => leaf.minY)), "all of A must be below H")
        .toBeGreaterThanOrEqual(hub[0]!.maxY);
    },
  },
);

checkLayout(
  "test_c06_02_DirectedCycle",
  <kite9-diagram id="dia">
    <kite9-glyph id="A" label="A" />
    <kite9-glyph id="B" label="B" />
    <kite9-glyph id="X" label="X" />
    {link("ab", "A", "B", { drawDirection: "right" })}
    {link("bx", "B", "X", { drawDirection: "right" })}
    {link("xa", "X", "A", { drawDirection: "right" })}
  </kite9-diagram>,
  {
    checks,
    assertRun({ layout }) {
      expect(
        layout.contradictions.ab ?? layout.contradictions.bx ?? layout.contradictions.xa,
        "at least one link must give up its rightward direction",
      ).toBeDefined();
    },
  },
);

checkLayout(
  "test_c06_03_ConflictingAxesBetweenSameEndpoints",
  <kite9-diagram id="dia">
    <kite9-glyph id="A" label="A" />
    <kite9-glyph id="B" label="B" />
    {link("right", "A", "B", { drawDirection: "right" })}
    {link("down", "A", "B", { drawDirection: "down" })}
  </kite9-diagram>,
  {
    checks,
    assertRun({ layout }) {
      expect(
        layout.contradictions.right ?? layout.contradictions.down,
        "the same two rectangles cannot share a row and also be separated vertically",
      ).toBeDefined();
    },
  },
);

checkLayout(
  "test_c06_04_EntryThroughLeavingOnlyBorder",
  <kite9-diagram id="dia">
    <kite9-glyph id="A" label="A" />
    <kite9-container id="B" style="--kite9-traversal: leaving">
      <kite9-glyph id="X" label="X" />
    </kite9-container>
    {link("ax", "A", "X", { drawDirection: "right" })}
  </kite9-diagram>,
  {
    checks: { allowContainedOverlap: true },
    assertRun({ layout }) {
      expect(layout.contradictions.ax, "A → X must enter B").toBeDefined();
    },
  },
);

checkLayout(
  "test_c06_05_AxisMultiNeighbourWithDownLinks",
  <kite9-diagram id="dia">
    <kite9-glyph id="A" label="A" />
    <kite9-glyph id="B" label="B" />
    <kite9-glyph id="C" label="C" />
    <kite9-glyph id="H" label="H" />
    <kite9-glyph id="X" label="X" />
    <kite9-glyph id="Y" label="Y" />
    <kite9-glyph id="Z" label="Z" />
    {link("ab", "A", "B", { drawDirection: "right" })}
    {link("ah", "A", "H", { drawDirection: "right" })}
    {link("ch", "C", "H", { drawDirection: "right" })}
    {link("ax", "A", "X", { drawDirection: "down" })}
    {link("by", "B", "Y", { drawDirection: "down" })}
    {link("cz", "C", "Z", { drawDirection: "down" })}
  </kite9-diagram>,
  {
    assertRun({ layout }) {
      expectDirectedPlacements(layout, [
        ["A", "B", "right"],
        ["A", "H", "right"],
        ["C", "H", "right"],
        ["A", "X", "down"],
        ["B", "Y", "down"],
        ["C", "Z", "down"],
      ]);

      const a = placementBounds(layout, "A");
      const h = placementBounds(layout, "H");
      const c = placementBounds(layout, "C");
      const z = placementBounds(layout, "Z");
      const firstRow = Math.max(a.top, h.top);
      const lastRow = Math.min(a.bottom, h.bottom);
      const firstCol = Math.max(c.left, z.left);
      const lastCol = Math.min(c.right, z.right);
      // A crossing is forced if even the extreme straight lanes intersect.
      const forcedCrossing = a.right < firstCol && lastCol < h.left &&
        c.bottom < firstRow && lastRow < z.top;

      test.fail(true, "Placement forces the horizontal A → H link across the downward C → Z link");
      expect(forcedCrossing, "A → H must not be forced across C ↓ Z").toBe(false);
    },
  },
);

const sources = ["A", "B", "C"];
const targets = ["X", "Y", "Z"];
const allToAll = sources.flatMap((from) => targets.map((to) => ({
  id: `${from}-${to}`,
  from,
  to,
})));

checkLayout(
  "test_c06_06_AllToAllDownLinks",
  <kite9-diagram id="dia">
    {[...sources, ...targets].map((id) => <kite9-glyph key={id} id={id} label={id} />)}
    {allToAll.map(({ id, from, to }) => link(id, from, to, { drawDirection: "down" }))}
  </kite9-diagram>,
  {
    assertRun({ layout }) {
      expect(
        allToAll.some(({ id }) => layout.contradictions[id] !== undefined),
        "the nine links of K₃,₃ cannot all stay straight and downward without crossing or overlapping",
      ).toBe(true);
    },
  },
);
