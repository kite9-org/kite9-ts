import { expect, test } from "@playwright/test";
import { checkLayout } from "../helpers/check-layout.tsx";
import { link } from "../helpers/link.js";

checkLayout(
  "test_P01_AxisAlignedMustKeepGlyphBelowHub",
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
    // Check this specific column order below, after confirming the layout artifacts exist.
    checks: { checkLayout: false },
    assertRun({ positions }) {
      expect(positions, "RHD leaf positions").toBeDefined();
      const hub = positions!.leaves.filter((leaf) => leaf.containerId === "H");
      const a = positions!.leaves.filter((leaf) => leaf.containerId === "A");
      expect(hub, "attachment leaves of H").toHaveLength(1);
      expect(a, "attachment leaves of A").toHaveLength(3);

      // The P1 merge joins two attachments of A, but the third ends up above H.
      test.fail(true, "Along-axis buddy merge breaks the column's H-before-A order");
      expect(Math.min(...a.map((leaf) => leaf.minY)), "all of A must be below H")
        .toBeGreaterThanOrEqual(hub[0]!.maxY);
    },
  },
);

const expectedOrder = ["A", "X", "Y", "B"] as const;
const glyphs = ["H", "left-branch", "right-branch", "A", "B", "X", "Y"];

checkLayout(
  "test_P08_FlatBranchesMustLeaveRoomForMidChain",
  <kite9-diagram id="dia">
    {glyphs.map((id) => <kite9-glyph key={id} id={id} label={id} />)}
    {link("l1", "H", "left-branch", { drawDirection: "down" })}
    {link("l2", "H", "right-branch", { drawDirection: "down" })}
    {link("l3", "left-branch", "A", { drawDirection: "down" })}
    {link("l4", "right-branch", "B", { drawDirection: "down" })}
    {link("l5", "X", "Y", { drawDirection: "right" })}
    {link("l6", "B", "Y", { drawDirection: "left" })}
    {link("l7", "A", "X", { drawDirection: "right" })}
  </kite9-diagram>,
  {
    assertRun({ positions }) {
      expect(positions, "RHD leaf positions").toBeDefined();
      const bounds = expectedOrder.map((id) => {
        const leaves = positions!.leaves.filter((leaf) => leaf.containerId === id);
        expect(leaves, `attachment leaves for ${id}`).toHaveLength(2);
        return {
          id,
          left: Math.min(...leaves.map((leaf) => leaf.minX)),
          right: Math.max(...leaves.map((leaf) => leaf.maxX)),
        };
      });

      // Only the known grouping defect is expected to fail, not the browser run or artifact checks.
      test.fail(true, "Ordinal fallbacks combine the flat branches before the mid chain is placed");
      for (let i = 1; i < bounds.length; i++) {
        const before = bounds[i - 1]!;
        const after = bounds[i]!;
        expect(before.right, `${before.id} must be entirely left of ${after.id}`).toBeLessThanOrEqual(after.left);
      }
    },
  },
);
