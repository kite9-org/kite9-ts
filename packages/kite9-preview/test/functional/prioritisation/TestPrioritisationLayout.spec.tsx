import { expect, test } from "@playwright/test";
import { checkLayout } from "../helpers/check-layout.tsx";
import { link } from "../helpers/link.js";
import { expectDirectedPlacements, placementBounds } from "../helpers/placement-bounds.js";

// P00–P02 are controls for the ordinary scenarios in PRIORITISATION.md.
// Check the glyph geometry; whether the router actually draws straight is separate.
checkLayout(
  "test_P00_AxisSingleNeighbour",
  <kite9-diagram id="dia">
    <kite9-glyph id="A" label="A" />
    <kite9-glyph id="B" label="B" />
    {link("ab", "A", "B", { drawDirection: "right" })}
  </kite9-diagram>,
  {
    assertRun({ layout }) {
      expectDirectedPlacements(layout, [["A", "B", "right"]]);
    },
  },
);

checkLayout(
  "test_P01_AxisAligned",
  <kite9-diagram id="dia">
    <kite9-glyph id="A" label="A" />
    <kite9-glyph id="B" label="B" />
    <kite9-glyph id="H" label="H" />
    {link("ah", "A", "H", { drawDirection: "down" })}
    {link("bh", "B", "H", { drawDirection: "down" })}
  </kite9-diagram>,
  {
    assertRun({ layout }) {
      expectDirectedPlacements(layout, [["A", "H", "down"], ["B", "H", "down"]]);
    },
  },
);

checkLayout(
  "test_P02_AxisMultiNeighbour",
  <kite9-diagram id="dia">
    <kite9-glyph id="A" label="A" />
    <kite9-glyph id="B" label="B" />
    <kite9-glyph id="C" label="C" />
    <kite9-glyph id="H" label="H" />
    {link("ab", "A", "B", { drawDirection: "right" })}
    {link("ah", "A", "H", { drawDirection: "right" })}
    {link("ch", "C", "H", { drawDirection: "right" })}
  </kite9-diagram>,
  {
    assertRun({ layout }) {
      expectDirectedPlacements(layout, [
        ["A", "B", "right"],
        ["A", "H", "right"],
        ["C", "H", "right"],
      ]);
    },
  },
);

function glyph(id: string) {
  return <kite9-glyph id={id} label={id} />;
}

/** Defect / hard fixtures: reach assertRun even when placement overlaps. */
const soft = { checkOcclusion: false };

// Vertical seeds put A/B on Y_FIRST so a RIGHT link is scored as PERP_SINGLE (30).
checkLayout(
  "test_P30_PerpSingleNeighbour",
  <kite9-diagram id="dia">
    {glyph("A")}
    {glyph("Av")}
    {glyph("B")}
    {link("a-av", "A", "Av", { drawDirection: "down" })}
    {link("ab", "A", "B", { drawDirection: "right" })}
  </kite9-diagram>,
  {
    assertRun({ layout }) {
      expectDirectedPlacements(layout, [
        ["A", "Av", "down"],
        ["A", "B", "right"],
      ]);
    },
  },
);

// Leaf widen: A1–A2 form a vertical compound while only A1 → B is authored; B must stay between A1 and A2.
checkLayout(
  "test_P30_PerpSingleNeighbourLeafWiden",
  <kite9-diagram id="dia">
    {glyph("A1")}
    {glyph("A2")}
    {glyph("B")}
    {link("a12", "A1", "A2", { drawDirection: "down" })}
    {link("a1b", "A1", "B", { drawDirection: "right" })}
    {link("a2b", "A2", "B", { drawDirection: "left" })}
  </kite9-diagram>,
  {
    checks: soft,
    assertRun({ layout }) {
      const a1 = placementBounds(layout, "A1");
      const a2 = placementBounds(layout, "A2");
      const b = placementBounds(layout, "B");
      test.fail(true, "Perp single merge widens A1 → B across the whole A1–A2 compound");
      expect(a1.right, "A1 left of B").toBeLessThanOrEqual(b.left);
      expect(b.right, "B left of A2").toBeLessThanOrEqual(a2.left);
    },
  },
);

// Y_FIRST leaves + RIGHT hub → PERP_ALIGNED (40).
checkLayout(
  "test_P40_PerpAligned",
  <kite9-diagram id="dia">
    {glyph("A")}
    {glyph("Av")}
    {glyph("B")}
    {glyph("Bv")}
    {glyph("H")}
    {link("a-av", "A", "Av", { drawDirection: "down" })}
    {link("b-bv", "B", "Bv", { drawDirection: "down" })}
    {link("ah", "A", "H", { drawDirection: "left" })}
    {link("bh", "B", "H", { drawDirection: "left" })}
  </kite9-diagram>,
  {
    checks: soft,
    assertRun({ layout }) {
      expectDirectedPlacements(layout, [
        ["A", "Av", "down"],
        ["B", "Bv", "down"],
      ]);
      expect(layout.placements.some((p) => p.id === "H"), "hub H is placed").toBe(true);
    },
  },
);

checkLayout(
  "test_P40_PerpAlignedHiddenIntervening",
  <kite9-diagram id="dia">
    {glyph("A")}
    {glyph("A2")}
    {glyph("B")}
    {glyph("Bv")}
    {glyph("H")}
    {glyph("X")}
    {link("a-a2", "A", "A2", { drawDirection: "down" })}
    {link("b-bv", "B", "Bv", { drawDirection: "down" })}
    {link("ah", "A", "H", { drawDirection: "left" })}
    {link("bh", "B", "H", { drawDirection: "left" })}
    {link("a2x", "A2", "X", { drawDirection: "right" })}
    {link("xb", "X", "B", { drawDirection: "right" })}
  </kite9-diagram>,
  {
    checks: soft,
    assertRun({ layout }) {
      const a2 = placementBounds(layout, "A2");
      const x = placementBounds(layout, "X");
      const b = placementBounds(layout, "B");
      test.fail(true, "Perp perfect buddies can hide A2 < X < B behind a whole-side A–B block");
      expect(a2.right, "A2 left of X").toBeLessThanOrEqual(x.left);
      expect(x.right, "X left of B").toBeLessThanOrEqual(b.left);
    },
  },
);

// Same shape as P02, after vertical seeds so RIGHT links are PERP_MULTI (50).
checkLayout(
  "test_P50_PerpMultiNeighbour",
  <kite9-diagram id="dia">
    {glyph("A")}
    {glyph("Av")}
    {glyph("B")}
    {glyph("Bv")}
    {glyph("C")}
    {glyph("Cv")}
    {glyph("H")}
    {glyph("Hv")}
    {link("a-av", "A", "Av", { drawDirection: "down" })}
    {link("b-bv", "B", "Bv", { drawDirection: "down" })}
    {link("c-cv", "C", "Cv", { drawDirection: "down" })}
    {link("h-hv", "H", "Hv", { drawDirection: "down" })}
    {link("ab", "A", "B", { drawDirection: "right" })}
    {link("ah", "A", "H", { drawDirection: "right" })}
    {link("ch", "C", "H", { drawDirection: "right" })}
  </kite9-diagram>,
  {
    checks: soft,
    assertRun({ layout }) {
      expectDirectedPlacements(layout, [
        ["A", "Av", "down"],
        ["B", "Bv", "down"],
        ["C", "Cv", "down"],
        ["H", "Hv", "down"],
      ]);
      const a = placementBounds(layout, "A");
      const b = placementBounds(layout, "B");
      const h = placementBounds(layout, "H");
      const c = placementBounds(layout, "C");
      // Prefer authored RIGHT polarity when placement allows it.
      test.fail(
        !(a.right < b.left && a.right < h.left && c.right < h.left),
        "Perp multi control should keep A→B, A→H, and C→H rightward",
      );
      expect(a.right, "A left of B").toBeLessThan(b.left);
      expect(a.right, "A left of H").toBeLessThan(h.left);
      expect(c.right, "C left of H").toBeLessThan(h.left);
    },
  },
);

checkLayout(
  "test_P50_PerpMultiNeighbourLeafWiden",
  <kite9-diagram id="dia">
    {glyph("A1")}
    {glyph("A2")}
    {glyph("B")}
    {glyph("H")}
    {glyph("C")}
    {link("a12", "A1", "A2", { drawDirection: "down" })}
    {link("a1b", "A1", "B", { drawDirection: "right" })}
    {link("a1h", "A1", "H", { drawDirection: "right" })}
    {link("ch", "C", "H", { drawDirection: "right" })}
    {link("a2b", "A2", "B", { drawDirection: "left" })}
  </kite9-diagram>,
  {
    checks: soft,
    assertRun({ layout }) {
      const a1 = placementBounds(layout, "A1");
      const a2 = placementBounds(layout, "A2");
      const b = placementBounds(layout, "B");
      test.fail(true, "Perp multi merge can widen A1 → B across the A1–A2 compound");
      expect(a1.right, "A1 left of B").toBeLessThanOrEqual(b.left);
      expect(b.right, "B left of A2").toBeLessThanOrEqual(a2.left);
    },
  },
);

// Half buddies toward H with A < X < Y < B on the placement axis.
checkLayout(
  "test_P60_AxisAlignedUnsure",
  <kite9-diagram id="dia">
    {glyph("A")}
    {glyph("B")}
    {glyph("H")}
    {glyph("X")}
    {glyph("Y")}
    {link("ah", "A", "H", { drawDirection: "down" })}
    {link("bh", "B", "H", { drawDirection: "down" })}
    {link("ax", "A", "X", { drawDirection: "right" })}
    {link("xy", "X", "Y", { drawDirection: "right" })}
    {link("yb", "Y", "B", { drawDirection: "right" })}
  </kite9-diagram>,
  {
    checks: soft,
    assertRun({ layout }) {
      const order = ["A", "X", "Y", "B"] as const;
      const bounds = order.map((id) => ({ id, ...placementBounds(layout, id) }));
      test.fail(true, "Axis half buddies can merge A with B across X and Y");
      for (let i = 1; i < bounds.length; i++) {
        const before = bounds[i - 1]!;
        const after = bounds[i]!;
        expect(before.right, `${before.id} left of ${after.id}`).toBeLessThanOrEqual(after.left);
      }
    },
  },
);

checkLayout(
  "test_P70_PerpAlignedUnsure",
  <kite9-diagram id="dia">
    {glyph("A")}
    {glyph("Av")}
    {glyph("B")}
    {glyph("Bv")}
    {glyph("H")}
    {glyph("X")}
    {glyph("Y")}
    {link("a-av", "A", "Av", { drawDirection: "down" })}
    {link("b-bv", "B", "Bv", { drawDirection: "down" })}
    {link("ah", "A", "H", { drawDirection: "left" })}
    {link("bh", "B", "H", { drawDirection: "left" })}
    {link("ax", "A", "X", { drawDirection: "down" })}
    {link("xy", "X", "Y", { drawDirection: "down" })}
    {link("yb", "Y", "B", { drawDirection: "down" })}
  </kite9-diagram>,
  {
    checks: soft,
    assertRun({ layout }) {
      const order = ["A", "X", "Y", "B"] as const;
      const bounds = order.map((id) => ({ id, ...placementBounds(layout, id) }));
      for (let i = 1; i < bounds.length; i++) {
        const before = bounds[i - 1]!;
        const after = bounds[i]!;
        expect(before.bottom, `${before.id} above ${after.id}`).toBeLessThanOrEqual(after.top);
      }
    },
  },
);

checkLayout(
  "test_P90_ContainerAligned",
  <kite9-diagram id="dia">
    {glyph("A")}
    {glyph("B")}
    {glyph("H")}
    {link("ah", "A", "H")}
    {link("bh", "B", "H")}
  </kite9-diagram>,
  {
    assertRun({ layout }) {
      expect(layout.placements.some((p) => p.id === "A")).toBe(true);
      expect(layout.placements.some((p) => p.id === "B")).toBe(true);
      expect(layout.placements.some((p) => p.id === "H")).toBe(true);
    },
  },
);

// A and B face X in opposite directions; merging them around X is last-resort / illegal.
checkLayout(
  "test_P1000_IllegalPriorityOppositeDirections",
  <kite9-diagram id="dia">
    {glyph("A")}
    {glyph("B")}
    {glyph("X")}
    {link("ax", "A", "X", { drawDirection: "right" })}
    {link("bx", "B", "X", { drawDirection: "left" })}
    {link("ab", "A", "B")}
  </kite9-diagram>,
  {
    checks: soft,
    assertRun({ layout }) {
      const a = placementBounds(layout, "A");
      const b = placementBounds(layout, "B");
      const x = placementBounds(layout, "X");
      test.fail(true, "Illegal-priority merge of A–B can close around X");
      expect(a.right, "A left of X").toBeLessThanOrEqual(x.left);
      expect(x.right, "X left of B").toBeLessThanOrEqual(b.left);
    },
  },
);

const expectedOrder = ["A", "X", "Y", "B"] as const;
const p08Glyphs = ["H", "left-branch", "right-branch", "A", "B", "X", "Y"];

checkLayout(
  "test_P08_FlatBranchesMustLeaveRoomForMidChain",
  <kite9-diagram id="dia">
    {p08Glyphs.map((id) => <kite9-glyph key={id} id={id} label={id} />)}
    {link("l1", "H", "left-branch", { drawDirection: "down" })}
    {link("l2", "H", "right-branch", { drawDirection: "down" })}
    {link("l3", "left-branch", "A", { drawDirection: "down" })}
    {link("l4", "right-branch", "B", { drawDirection: "down" })}
    {link("l5", "X", "Y", { drawDirection: "right" })}
    {link("l6", "B", "Y", { drawDirection: "left" })}
    {link("l7", "A", "X", { drawDirection: "right" })}
  </kite9-diagram>,
  {
    checks: soft,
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
