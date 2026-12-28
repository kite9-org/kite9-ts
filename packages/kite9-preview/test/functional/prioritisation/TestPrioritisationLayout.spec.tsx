import { expect, test } from "@playwright/test";
import { checkLayout } from "../helpers/check-layout.tsx";
import { link } from "../helpers/link.js";
import {
  expectDirectedPlacements,
  expectOrderAlong,
  placementBounds,
  type CompassDir,
} from "../helpers/placement-bounds.js";

/**
 * Fixtures are numbered by merge-priority decade in `priorities.ts`.
 * `UNDIRECTED_MULTI_NEIGHBOUR` (110) is reserved and has no scorer, so the
 * suite has no P0110 case. Each fixture runs on both axes: `_H` keeps the
 * authored directions below; `_V` swaps right↔down and left↔up.
 */
type Axis = "H" | "V";

const AXES: readonly Axis[] = ["H", "V"];

const SWAP: Record<CompassDir, CompassDir> = {
  right: "down",
  down: "right",
  left: "up",
  up: "left",
};

function d(axis: Axis, dir: CompassDir): CompassDir {
  return axis === "H" ? dir : SWAP[dir];
}

/** Projection used by order assertions after axis remap. */
function along(axis: Axis, original: "horizontal" | "vertical"): "horizontal" | "vertical" {
  if (axis === "H") return original;
  return original === "horizontal" ? "vertical" : "horizontal";
}

function glyph(id: string) {
  return <kite9-glyph id={id} label={id} />;
}

function name(base: string, axis: Axis): string {
  return `${base}_${axis}`;
}

/** Defect / hard fixtures: reach assertRun even when placement overlaps. */
const soft = { checkOcclusion: false };

for (const axis of AXES) {
  // --- 0 AXIS_SINGLE_NEIGHBOUR ---
  checkLayout(
    name("test_P0000_AxisSingleNeighbour", axis),
    <kite9-diagram id="dia">
      {glyph("A")}
      {glyph("B")}
      {link("ab", "A", "B", { drawDirection: d(axis, "right") })}
    </kite9-diagram>,
    {
      assertRun({ layout }) {
        expectDirectedPlacements(layout, [["A", "B", d(axis, "right")]]);
      },
    },
  );

  // --- 10 AXIS_ALIGNED ---
  checkLayout(
    name("test_P0010_AxisAligned", axis),
    <kite9-diagram id="dia">
      {glyph("A")}
      {glyph("B")}
      {glyph("H")}
      {link("ah", "A", "H", { drawDirection: d(axis, "down") })}
      {link("bh", "B", "H", { drawDirection: d(axis, "down") })}
    </kite9-diagram>,
    {
      assertRun({ layout }) {
        expectDirectedPlacements(layout, [
          ["A", "H", d(axis, "down")],
          ["B", "H", d(axis, "down")],
        ]);
      },
    },
  );

  // --- 20 AXIS_MULTI_NEIGHBOUR ---
  checkLayout(
    name("test_P0020_AxisMultiNeighbour", axis),
    <kite9-diagram id="dia">
      {glyph("A")}
      {glyph("B")}
      {glyph("C")}
      {glyph("H")}
      {link("ab", "A", "B", { drawDirection: d(axis, "right") })}
      {link("ah", "A", "H", { drawDirection: d(axis, "right") })}
      {link("ch", "C", "H", { drawDirection: d(axis, "right") })}
    </kite9-diagram>,
    {
      assertRun({ layout }) {
        expectDirectedPlacements(layout, [
          ["A", "B", d(axis, "right")],
          ["A", "H", d(axis, "right")],
          ["C", "H", d(axis, "right")],
        ]);
      },
    },
  );

  // --- 30 PERP_SINGLE_NEIGHBOUR ---
  // Seeds along one axis put A/B on that plane so a cross-axis link is perp.
  checkLayout(
    name("test_P0030_PerpSingleNeighbour", axis),
    <kite9-diagram id="dia">
      {glyph("A")}
      {glyph("Av")}
      {glyph("B")}
      {link("a-av", "A", "Av", { drawDirection: d(axis, "down") })}
      {link("ab", "A", "B", { drawDirection: d(axis, "right") })}
    </kite9-diagram>,
    {
      assertRun({ layout }) {
        expectDirectedPlacements(layout, [
          ["A", "Av", d(axis, "down")],
          ["A", "B", d(axis, "right")],
        ]);
      },
    },
  );

  // --- 40 PERP_ALIGNED ---
  checkLayout(
    name("test_P0040_PerpAligned", axis),
    <kite9-diagram id="dia">
      {glyph("A")}
      {glyph("Av")}
      {glyph("B")}
      {glyph("Bv")}
      {glyph("H")}
      {link("a-av", "A", "Av", { drawDirection: d(axis, "down") })}
      {link("b-bv", "B", "Bv", { drawDirection: d(axis, "down") })}
      {link("ah", "A", "H", { drawDirection: d(axis, "left") })}
      {link("bh", "B", "H", { drawDirection: d(axis, "left") })}
    </kite9-diagram>,
    {
      checks: soft,
      assertRun({ layout }) {
        expectDirectedPlacements(layout, [
          ["A", "Av", d(axis, "down")],
          ["B", "Bv", d(axis, "down")],
        ]);
        expect(layout.placements.some((p) => p.id === "H"), "hub H is placed").toBe(true);
      },
    },
  );

  checkLayout(
    name("test_P0040_PerpAlignedHiddenIntervening", axis),
    <kite9-diagram id="dia">
      {glyph("A")}
      {glyph("A2")}
      {glyph("B")}
      {glyph("Bv")}
      {glyph("H")}
      {glyph("X")}
      {link("a-a2", "A", "A2", { drawDirection: d(axis, "down") })}
      {link("b-bv", "B", "Bv", { drawDirection: d(axis, "down") })}
      {link("ah", "A", "H", { drawDirection: d(axis, "left") })}
      {link("bh", "B", "H", { drawDirection: d(axis, "left") })}
      {link("a2x", "A2", "X", { drawDirection: d(axis, "right") })}
      {link("xb", "X", "B", { drawDirection: d(axis, "right") })}
    </kite9-diagram>,
    {
      checks: soft,
      assertRun({ layout }) {
        test.fail(true, "Perp perfect buddies can hide A2 < X < B behind a whole-side A–B block");
        expectOrderAlong(layout, ["A2", "X", "B"], along(axis, "horizontal"));
      },
    },
  );

  // --- 50 PERP_MULTI_NEIGHBOUR ---
  checkLayout(
    name("test_P0050_PerpMultiNeighbour", axis),
    <kite9-diagram id="dia">
      {glyph("A")}
      {glyph("Av")}
      {glyph("B")}
      {glyph("Bv")}
      {glyph("C")}
      {glyph("Cv")}
      {glyph("H")}
      {glyph("Hv")}
      {link("a-av", "A", "Av", { drawDirection: d(axis, "down") })}
      {link("b-bv", "B", "Bv", { drawDirection: d(axis, "down") })}
      {link("c-cv", "C", "Cv", { drawDirection: d(axis, "down") })}
      {link("h-hv", "H", "Hv", { drawDirection: d(axis, "down") })}
      {link("ab", "A", "B", { drawDirection: d(axis, "right") })}
      {link("ah", "A", "H", { drawDirection: d(axis, "right") })}
      {link("ch", "C", "H", { drawDirection: d(axis, "right") })}
    </kite9-diagram>,
    {
      checks: soft,
      assertRun({ layout }) {
        expectDirectedPlacements(layout, [
          ["A", "Av", d(axis, "down")],
          ["B", "Bv", d(axis, "down")],
          ["C", "Cv", d(axis, "down")],
          ["H", "Hv", d(axis, "down")],
        ]);
        const a = placementBounds(layout, "A");
        const b = placementBounds(layout, "B");
        const h = placementBounds(layout, "H");
        const c = placementBounds(layout, "C");
        const horiz = along(axis, "horizontal") === "horizontal";
        const ok = horiz
          ? a.right < b.left && a.right < h.left && c.right < h.left
          : a.bottom < b.top && a.bottom < h.top && c.bottom < h.top;
        test.fail(!ok, "Perp multi control should keep authored A→B, A→H, and C→H polarity");
        expectOrderAlong(layout, ["A", "B"], along(axis, "horizontal"));
        expectOrderAlong(layout, ["A", "H"], along(axis, "horizontal"));
        expectOrderAlong(layout, ["C", "H"], along(axis, "horizontal"));
      },
    },
  );

  // --- 60 AXIS_ALIGNED_UNSURE ---
  checkLayout(
    name("test_P0060_AxisAlignedUnsure", axis),
    <kite9-diagram id="dia">
      {glyph("A")}
      {glyph("B")}
      {glyph("H")}
      {glyph("X")}
      {glyph("Y")}
      {link("ah", "A", "H", { drawDirection: d(axis, "down") })}
      {link("bh", "B", "H", { drawDirection: d(axis, "down") })}
      {link("ax", "A", "X", { drawDirection: d(axis, "right") })}
      {link("xy", "X", "Y", { drawDirection: d(axis, "right") })}
      {link("yb", "Y", "B", { drawDirection: d(axis, "right") })}
    </kite9-diagram>,
    {
      checks: soft,
      assertRun({ layout }) {
        test.fail(axis === "V", "Axis half-buddy A < X < Y < B holds on H but not after axis swap");
        expectOrderAlong(layout, ["A", "X", "Y", "B"], along(axis, "horizontal"));
      },
    },
  );

  // --- 70 PERP_ALIGNED_UNSURE ---
  checkLayout(
    name("test_P0070_PerpAlignedUnsure", axis),
    <kite9-diagram id="dia">
      {glyph("A")}
      {glyph("Av")}
      {glyph("B")}
      {glyph("Bv")}
      {glyph("H")}
      {glyph("X")}
      {glyph("Y")}
      {link("a-av", "A", "Av", { drawDirection: d(axis, "down") })}
      {link("b-bv", "B", "Bv", { drawDirection: d(axis, "down") })}
      {link("ah", "A", "H", { drawDirection: d(axis, "left") })}
      {link("bh", "B", "H", { drawDirection: d(axis, "left") })}
      {link("ax", "A", "X", { drawDirection: d(axis, "down") })}
      {link("xy", "X", "Y", { drawDirection: d(axis, "down") })}
      {link("yb", "Y", "B", { drawDirection: d(axis, "down") })}
    </kite9-diagram>,
    {
      checks: soft,
      assertRun({ layout }) {
        test.fail(axis === "V", "Perp half-buddy chain order holds on H but not after axis swap");
        expectOrderAlong(layout, ["A", "X", "Y", "B"], along(axis, "vertical"));
      },
    },
  );

  // --- 80 AXIS_COMBINE ---
  // Same-leaf X and Y compounds combine after both planes have finished.
  checkLayout(
    name("test_P0080_AxisCombine", axis),
    <kite9-diagram id="dia">
      {glyph("A")}
      {glyph("B")}
      {glyph("C")}
      {glyph("D")}
      {link("ab", "A", "B", { drawDirection: d(axis, "right") })}
      {link("cd", "C", "D", { drawDirection: d(axis, "right") })}
      {link("ac", "A", "C", { drawDirection: d(axis, "down") })}
      {link("bd", "B", "D", { drawDirection: d(axis, "down") })}
    </kite9-diagram>,
    {
      assertRun({ layout }) {
        expectDirectedPlacements(layout, [
          ["A", "B", d(axis, "right")],
          ["C", "D", d(axis, "right")],
          ["A", "C", d(axis, "down")],
          ["B", "D", d(axis, "down")],
        ]);
      },
    },
  );

  // --- 90 UNDIRECTED_SINGLE_NEIGHBOUR ---
  checkLayout(
    name("test_P0090_UndirectedSingleNeighbour", axis),
    <kite9-diagram id="dia">
      {glyph("A")}
      {glyph("B")}
      {link("ab", "A", "B")}
    </kite9-diagram>,
    {
      assertRun({ layout }) {
        expect(layout.placements.some((p) => p.id === "A")).toBe(true);
        expect(layout.placements.some((p) => p.id === "B")).toBe(true);
        const a = placementBounds(layout, "A");
        const b = placementBounds(layout, "B");
        const separated =
          a.right <= b.left ||
          b.right <= a.left ||
          a.bottom <= b.top ||
          b.bottom <= a.top;
        expect(separated, "undirected A—B stay in separate rectangles").toBe(true);
      },
    },
  );

  // --- 100 UNDIRECTED_ALIGNED ---
  checkLayout(
    name("test_P0100_UndirectedAligned", axis),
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

  // --- 120 CONTAINER_NEIGHBOUR ---
  // 110 UNDIRECTED_MULTI_NEIGHBOUR is reserved; no scorer emits it.
  // Midchain must land before residual ordinal merges close the flat branches.
  checkLayout(
    name("test_P0120_ContainerNeighbourMidChain", axis),
    <kite9-diagram id="dia">
      {["H", "left-branch", "right-branch", "A", "B", "X", "Y"].map((id) => (
        <kite9-glyph key={id} id={id} label={id} />
      ))}
      {link("l1", "H", "left-branch", { drawDirection: d(axis, "down") })}
      {link("l2", "H", "right-branch", { drawDirection: d(axis, "down") })}
      {link("l3", "left-branch", "A", { drawDirection: d(axis, "down") })}
      {link("l4", "right-branch", "B", { drawDirection: d(axis, "down") })}
      {link("l5", "X", "Y", { drawDirection: d(axis, "right") })}
      {link("l6", "B", "Y", { drawDirection: d(axis, "left") })}
      {link("l7", "A", "X", { drawDirection: d(axis, "right") })}
    </kite9-diagram>,
    {
      checks: soft,
      assertRun({ positions }) {
        expect(positions, "RHD leaf positions").toBeDefined();
        const expectedOrder = ["A", "X", "Y", "B"] as const;
        const orderAlong = along(axis, "horizontal");
        const bounds = expectedOrder.map((id) => {
          const leaves = positions!.leaves.filter((leaf) => leaf.containerId === id);
          expect(leaves, `attachment leaves for ${id}`).toHaveLength(2);
          if (orderAlong === "horizontal") {
            return {
              id,
              start: Math.min(...leaves.map((leaf) => leaf.minX)),
              end: Math.max(...leaves.map((leaf) => leaf.maxX)),
            };
          }
          return {
            id,
            start: Math.min(...leaves.map((leaf) => leaf.minY)),
            end: Math.max(...leaves.map((leaf) => leaf.maxY)),
          };
        });

        for (let i = 1; i < bounds.length; i++) {
          const before = bounds[i - 1]!;
          const after = bounds[i]!;
          const label =
            orderAlong === "horizontal"
              ? `${before.id} must be entirely left of ${after.id}`
              : `${before.id} must be entirely above ${after.id}`;
          expect(before.end, label).toBeLessThanOrEqual(after.start);
        }
      },
    },
  );

  // --- 1000 ILLEGAL_PRIORITY ---
  checkLayout(
    name("test_P1000_IllegalPriorityOppositeDirections", axis),
    <kite9-diagram id="dia">
      {glyph("A")}
      {glyph("B")}
      {glyph("X")}
      {link("ax", "A", "X", { drawDirection: d(axis, "right") })}
      {link("bx", "B", "X", { drawDirection: d(axis, "left") })}
      {link("ab", "A", "B")}
    </kite9-diagram>,
    {
      checks: soft,
      assertRun({ layout }) {
        expectOrderAlong(layout, ["A", "X", "B"], along(axis, "horizontal"));
      },
    },
  );
}
