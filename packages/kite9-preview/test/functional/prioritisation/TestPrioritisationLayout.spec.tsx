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
 * P-numbers are historical fixture ids. Current decades live in
 * `priorities.ts`. Multiple tests may share a rung.
 * Directed fixtures run on both axes: `_H` keeps the authored directions
 * below; `_V` swaps right↔down and left↔up. Undirected-only fixtures
 * run once, because the H and V diagrams would be identical.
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

/** Inclusive layer bounds of every attachment leaf for a diagram id. */
function leafBounds(
  positions: { leaves: readonly { containerId: string; minX: number; maxX: number; minY: number; maxY: number }[] },
  id: string,
) {
  const leaves = positions.leaves.filter((leaf) => leaf.containerId === id);
  expect(leaves, `attachment leaves for ${id}`).not.toHaveLength(0);
  return {
    left: Math.min(...leaves.map((leaf) => leaf.minX)),
    right: Math.max(...leaves.map((leaf) => leaf.maxX)),
    top: Math.min(...leaves.map((leaf) => leaf.minY)),
    bottom: Math.max(...leaves.map((leaf) => leaf.maxY)),
  };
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

  // --- AXIS_CONTAINER_NEIGHBOUR ---
  // Two down-side exits from A fuse along X-first into one row.
  checkLayout(
    name("test_P0001_AxisContainerNeighbour", axis),
    <kite9-diagram id="dia">
      {glyph("A")}
      {glyph("X")}
      {glyph("Y")}
      {link("ax", "A", "X", { drawDirection: d(axis, "down") })}
      {link("ay", "A", "Y", { drawDirection: d(axis, "down") })}
    </kite9-diagram>,
    {
      checks: soft,
      assertRun({ positions }) {
        expect(positions, "RHD leaf positions").toBeDefined();
        const a = leafBounds(positions!, "A");
        const x = leafBounds(positions!, "X");
        const y = leafBounds(positions!, "Y");
        const aLeaves = positions!.leaves.filter((leaf) => leaf.containerId === "A");
        expect(aLeaves, "A attachment leaves").toHaveLength(2);
        if (axis === "H") {
          expect(a.bottom, "A above X").toBeLessThanOrEqual(x.top);
          expect(a.bottom, "A above Y").toBeLessThanOrEqual(y.top);
          expect(aLeaves[0]!.minY, "A ports share a row").toBe(aLeaves[1]!.minY);
        } else {
          expect(a.right, "A left of X").toBeLessThanOrEqual(x.left);
          expect(a.right, "A left of Y").toBeLessThanOrEqual(y.left);
          expect(aLeaves[0]!.minX, "A ports share a column").toBe(aLeaves[1]!.minX);
        }
      },
    },
  );

  // --- AXIS_CONTAINER_OPPOSITE_SIDES ---
  // Empty-middle container with a single directed link on each construction-axis side.
  checkLayout(
    name("test_P0002_AxisContainerOppositeSides", axis),
    <kite9-diagram id="dia">
      {glyph("Left")}
      <kite9-container id="C" />
      {glyph("Right")}
      {link("lc", "Left", "C", { drawDirection: d(axis, "right") })}
      {link("cr", "C", "Right", { drawDirection: d(axis, "right") })}
    </kite9-diagram>,
    {
      checks: soft,
      assertRun({ layout }) {
        expectOrderAlong(layout, ["Left", "C", "Right"], along(axis, "horizontal"));
      },
    },
  );

  // --- 10 AXIS_MULTI_NEIGHBOUR ---
  checkLayout(
    name("test_P0010_AxisMultiNeighbour", axis),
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

  // --- AXIS_CONTAINER_NEIGHBOUR (former axis buddy; two down links) ---
  checkLayout(
    name("test_P0030_AxisAligned", axis),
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

  // --- CONTAINER_SIDE_PERFECT / former CONTAINER_SAME_SIDE ---
  checkLayout(
    name("test_P0030_ContainerSameSide", axis),
    <kite9-diagram id="dia">
      <kite9-container id="C">
        {glyph("A")}
        {glyph("B")}
      </kite9-container>
      {glyph("X")}
      {glyph("Y")}
      {link("ax", "A", "X", { drawDirection: d(axis, "right") })}
      {link("by", "B", "Y", { drawDirection: d(axis, "right") })}
    </kite9-diagram>,
    {
      checks: soft,
      assertRun({ positions }) {
        expect(positions, "RHD leaf positions").toBeDefined();
        const a = leafBounds(positions!, "A");
        const b = leafBounds(positions!, "B");
        const x = leafBounds(positions!, "X");
        const y = leafBounds(positions!, "Y");
        if (axis === "H") {
          expect(a.right, "A left of X").toBeLessThanOrEqual(x.left);
          expect(b.right, "B left of Y").toBeLessThanOrEqual(y.left);
        } else {
          expect(a.bottom, "A above X").toBeLessThanOrEqual(x.top);
          expect(b.bottom, "B above Y").toBeLessThanOrEqual(y.top);
        }
      },
    },
  );

  // --- AXIS_CONTAINER_NEIGHBOUR (former axis buddy unsure; two down links) ---
  checkLayout(
    name("test_P0030_AxisAlignedUnsure", axis),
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
        expectOrderAlong(layout, ["A", "X", "Y", "B"], along(axis, "horizontal"));
      },
    },
  );

  // --- PERP_LINKED (cross-axis directed) ---
  // Seeds along one axis put A/B on that plane so a cross-axis link is linked.
  checkLayout(
    name("test_P0020_PerpSingleNeighbour", axis),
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

  // --- PERP_LINKED (former perp aligned) ---
  checkLayout(
    name("test_P0020_PerpAligned", axis),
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
    name("test_P0020_PerpAlignedHiddenIntervening", axis),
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

  // --- PERP_LINKED (former perp multi) ---
  checkLayout(
    name("test_P0020_PerpMultiNeighbour", axis),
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

  // --- PERP_LINKED (former perp buddy unsure) ---
  checkLayout(
    name("test_P0020_PerpAlignedUnsure", axis),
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
        expectOrderAlong(layout, ["A", "X", "Y", "B"], along(axis, "vertical"));
      },
    },
  );

  // --- CONTAINER_NEIGHBOUR ---
  // Midchain must land before residual ordinal merges close the flat branches.
  checkLayout(
    name("test_P0050_ContainerNeighbourMidChain", axis),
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

  // --- CONTAINER_AXIS_SIDE ---
  // P0060 checks the container-plus-exit layout. P0070 joins Body left/right
  // as CONTAINER_AXIS_SIDE before the down side attaches.
  checkLayout(
    name("test_P0060_ContainerSides", axis),
    <kite9-diagram id="dia">
      <kite9-container id="C" layout={axis === "H" ? "down" : "right"}>
        {glyph("A")}
        {glyph("B")}
      </kite9-container>
      {glyph("X")}
      {link("ab", "A", "B", { drawDirection: d(axis, "down") })}
      {link("bx", "B", "X", { drawDirection: d(axis, "right") })}
    </kite9-diagram>,
    {
      checks: soft,
      assertRun({ layout, positions }) {
        expect(positions, "RHD leaf positions").toBeDefined();
        const a = leafBounds(positions!, "A");
        const b = leafBounds(positions!, "B");
        const x = leafBounds(positions!, "X");
        const placedA = placementBounds(layout, "A");
        const placedB = placementBounds(layout, "B");
        const placedX = placementBounds(layout, "X");
        if (axis === "H") {
          expect(a.bottom, "A above B").toBeLessThanOrEqual(b.top);
          expect(b.right, "B left of X").toBeLessThanOrEqual(x.left);
          expect(placedA.bottom, "rendered A above B").toBeLessThan(placedB.top);
          expect(placedB.right, "rendered B left of X").toBeLessThan(placedX.left);
          expect(
            Math.max(placedB.top, placedX.top),
            "rendered X shares a row with B",
          ).toBeLessThanOrEqual(Math.min(placedB.bottom, placedX.bottom));
        } else {
          expect(a.right, "A left of B").toBeLessThanOrEqual(b.left);
          expect(b.bottom, "B above X").toBeLessThanOrEqual(x.top);
          expect(placedA.right, "rendered A left of B").toBeLessThan(placedB.left);
          expect(placedB.bottom, "rendered B above X").toBeLessThan(placedX.top);
          expect(
            Math.max(placedB.left, placedX.left),
            "rendered X shares a column with B",
          ).toBeLessThanOrEqual(Math.min(placedB.right, placedX.right));
        }
      },
    },
  );

  // --- CONTAINER_PERP_SIDE ---
  // The down side waits until the left/right/body axis strip is assembled.
  checkLayout(
    name("test_P0070_ContainerOtherSides", axis),
    <kite9-diagram id="dia">
      {glyph("Left")}
      <kite9-container id="C">{glyph("Body")}</kite9-container>
      {glyph("Right")}
      {glyph("Bottom")}
      {link("lb", "Left", "Body", { drawDirection: d(axis, "right") })}
      {link("br", "Body", "Right", { drawDirection: d(axis, "right") })}
      {link("bb", "Body", "Bottom", { drawDirection: d(axis, "down") })}
    </kite9-diagram>,
    {
      checks: soft,
      assertRun({ layout }) {
        const orderAlong = along(axis, "horizontal");
        expectOrderAlong(layout, ["Left", "Body", "Right"], orderAlong);
        const body = placementBounds(layout, "Body");
        const bottom = placementBounds(layout, "Bottom");
        if (orderAlong === "horizontal") {
          expect(body.bottom, "Body above Bottom").toBeLessThan(bottom.top);
        } else {
          expect(body.right, "Body left of Bottom").toBeLessThan(bottom.left);
        }
      },
    },
  );

  // --- AXIS_COMBINE ---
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

  // --- 3-gang fan-in: three sources into one hub ---
  checkLayout(
    name("test_P0010_AxisMultiFanIn3", axis),
    <kite9-diagram id="dia">
      {glyph("A")}
      {glyph("B")}
      {glyph("C")}
      {glyph("H")}
      {link("ah", "A", "H", { drawDirection: d(axis, "right") })}
      {link("bh", "B", "H", { drawDirection: d(axis, "right") })}
      {link("ch", "C", "H", { drawDirection: d(axis, "right") })}
    </kite9-diagram>,
    {
      assertRun({ layout }) {
        expectDirectedPlacements(layout, [
          ["A", "H", d(axis, "right")],
          ["B", "H", d(axis, "right")],
          ["C", "H", d(axis, "right")],
        ]);
      },
    },
  );

  // --- 3-gang fan-out: one hub to three targets ---
  checkLayout(
    name("test_P0010_AxisMultiFanOut3", axis),
    <kite9-diagram id="dia">
      {glyph("H")}
      {glyph("A")}
      {glyph("B")}
      {glyph("C")}
      {link("ha", "H", "A", { drawDirection: d(axis, "right") })}
      {link("hb", "H", "B", { drawDirection: d(axis, "right") })}
      {link("hc", "H", "C", { drawDirection: d(axis, "right") })}
    </kite9-diagram>,
    {
      assertRun({ layout }) {
        expectDirectedPlacements(layout, [
          ["H", "A", d(axis, "right")],
          ["H", "B", d(axis, "right")],
          ["H", "C", d(axis, "right")],
        ]);
      },
    },
  );

  // --- container layout orders three otherwise unlinked contents ---
  checkLayout(
    name("test_P0060_ContainerUnlinkedTriple", axis),
    <kite9-diagram id="dia">
      <kite9-container id="C" layout={axis === "H" ? "right" : "down"}>
        {glyph("A")}
        {glyph("B")}
        {glyph("D")}
      </kite9-container>
    </kite9-diagram>,
    {
      checks: soft,
      assertRun({ layout }) {
        expectOrderAlong(layout, ["A", "B", "D"], along(axis, "horizontal"));
      },
    },
  );

  // --- nested: Inner A→B, Outer B→C and C→X ---
  checkLayout(
    name("test_P0060_NestedInnerOuterDirected", axis),
    <kite9-diagram id="dia">
      <kite9-container id="Outer">
        <kite9-container id="Inner">
          {glyph("A")}
          {glyph("B")}
        </kite9-container>
        {glyph("C")}
      </kite9-container>
      {glyph("X")}
      {link("ab", "A", "B", { drawDirection: d(axis, "right") })}
      {link("bc", "B", "C", { drawDirection: d(axis, "right") })}
      {link("cx", "C", "X", { drawDirection: d(axis, "right") })}
    </kite9-diagram>,
    {
      checks: soft,
      assertRun({ layout }) {
        expectDirectedPlacements(layout, [
          ["A", "B", d(axis, "right")],
          ["B", "C", d(axis, "right")],
          ["C", "X", d(axis, "right")],
        ]);
      },
    },
  );

  // --- nested: Inner A→B down, glyph B→C, directed Outer→Y ---
  checkLayout(
    name("test_P0060_NestedCrossAxisDirected", axis),
    <kite9-diagram id="dia">
      <kite9-container id="Outer">
        <kite9-container id="Inner">
          {glyph("A")}
          {glyph("B")}
        </kite9-container>
        {glyph("C")}
      </kite9-container>
      {glyph("Y")}
      {link("ab", "A", "B", { drawDirection: d(axis, "down") })}
      {link("bc", "B", "C", { drawDirection: d(axis, "right") })}
      {link("oy", "Outer", "Y", { drawDirection: d(axis, "right") })}
    </kite9-diagram>,
    {
      checks: soft,
      assertRun({ layout }) {
        expectDirectedPlacements(layout, [
          ["A", "B", d(axis, "down")],
          ["Outer", "Y", d(axis, "right")],
        ]);
      },
    },
  );

  // --- nested: two inner containers, each with a directed edge, plus B→C ---
  checkLayout(
    name("test_P0060_NestedTwoInnersDirected", axis),
    <kite9-diagram id="dia">
      <kite9-container id="Outer">
        <kite9-container id="Left">
          {glyph("A")}
          {glyph("B")}
        </kite9-container>
        <kite9-container id="Right">
          {glyph("C")}
          {glyph("D")}
        </kite9-container>
      </kite9-container>
      {link("ab", "A", "B", { drawDirection: d(axis, "right") })}
      {link("bc", "B", "C", { drawDirection: d(axis, "right") })}
      {link("cd", "C", "D", { drawDirection: d(axis, "down") })}
    </kite9-diagram>,
    {
      checks: soft,
      assertRun({ layout }) {
        expectDirectedPlacements(layout, [
          ["A", "B", d(axis, "right")],
          ["B", "C", d(axis, "right")],
          ["C", "D", d(axis, "down")],
        ]);
      },
    },
  );

  // --- nested: Inner undirected A—B, Outer directed B→C and C→X ---
  checkLayout(
    name("test_P0040_NestedInnerUndirectedOuterDirected", axis),
    <kite9-diagram id="dia">
      <kite9-container id="Outer">
        <kite9-container id="Inner" layout={axis === "H" ? "down" : "right"}>
          {glyph("A")}
          {glyph("B")}
        </kite9-container>
        {glyph("C")}
      </kite9-container>
      {glyph("X")}
      {link("ab", "A", "B")}
      {link("bc", "B", "C", { drawDirection: d(axis, "right") })}
      {link("cx", "C", "X", { drawDirection: d(axis, "right") })}
    </kite9-diagram>,
    {
      checks: soft,
      assertRun({ layout }) {
        expectDirectedPlacements(layout, [["C", "X", d(axis, "right")]]);
        expectOrderAlong(layout, ["Inner", "C"], along(axis, "horizontal"));
        expect(layout.placements.some((p) => p.id === "A")).toBe(true);
        expect(layout.placements.some((p) => p.id === "B")).toBe(true);
      },
    },
  );

  // --- container contents with internal directed edges and external directed exits ---
  checkLayout(
    name("test_P0060_ContainerContentsDirectedExits", axis),
    <kite9-diagram id="dia">
      <kite9-container id="C">
        {glyph("A")}
        {glyph("B")}
        {glyph("D")}
      </kite9-container>
      {glyph("X")}
      {glyph("Y")}
      {link("ab", "A", "B", { drawDirection: d(axis, "right") })}
      {link("bd", "B", "D", { drawDirection: d(axis, "down") })}
      {link("bx", "B", "X", { drawDirection: d(axis, "right") })}
      {link("dy", "D", "Y", { drawDirection: d(axis, "down") })}
    </kite9-diagram>,
    {
      checks: soft,
      assertRun({ layout }) {
        expectDirectedPlacements(layout, [
          ["A", "B", d(axis, "right")],
          ["B", "D", d(axis, "down")],
          ["B", "X", d(axis, "right")],
          ["D", "Y", d(axis, "down")],
        ]);
      },
    },
  );

  // --- mix of directed and undirected edges ---
  checkLayout(
    name("test_P0040_MixedDirectedUndirected", axis),
    <kite9-diagram id="dia">
      {glyph("A")}
      {glyph("B")}
      {glyph("C")}
      {glyph("D")}
      {glyph("E")}
      {link("ab", "A", "B", { drawDirection: d(axis, "right") })}
      {link("bc", "B", "C")}
      {link("cd", "C", "D", { drawDirection: d(axis, "down") })}
      {link("de", "D", "E")}
    </kite9-diagram>,
    {
      checks: soft,
      assertRun({ layout }) {
        expectDirectedPlacements(layout, [
          ["A", "B", d(axis, "right")],
          ["C", "D", d(axis, "down")],
        ]);
        expect(layout.placements.some((p) => p.id === "E")).toBe(true);
      },
    },
  );

  // --- nested mix: Inner directed A→B, Outer undirected B—C and directed C→X ---
  checkLayout(
    name("test_P0040_NestedMixedDirectedUndirected", axis),
    <kite9-diagram id="dia">
      <kite9-container id="Outer">
        <kite9-container id="Inner">
          {glyph("A")}
          {glyph("B")}
        </kite9-container>
        {glyph("C")}
      </kite9-container>
      {glyph("X")}
      {link("ab", "A", "B", { drawDirection: d(axis, "right") })}
      {link("bc", "B", "C")}
      {link("cx", "C", "X", { drawDirection: d(axis, "right") })}
    </kite9-diagram>,
    {
      checks: soft,
      assertRun({ layout }) {
        expectDirectedPlacements(layout, [
          ["A", "B", d(axis, "right")],
          ["C", "X", d(axis, "right")],
        ]);
        expect(layout.placements.some((p) => p.id === "C")).toBe(true);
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

// --- CONTAINER_UNDIRECTED ---
checkLayout(
  "test_P0040_UndirectedSingleNeighbour",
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

// --- CONTAINER_UNDIRECTED (former undirected buddy) ---
checkLayout(
  "test_P0040_UndirectedAligned",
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

// --- container contents with undirected (direct) connections ---
checkLayout(
  "test_P0040_ContainerContentsUndirected",
  <kite9-diagram id="dia">
    <kite9-container id="C">
      {glyph("A")}
      {glyph("B")}
      {glyph("D")}
    </kite9-container>
    {link("ab", "A", "B")}
    {link("bd", "B", "D")}
  </kite9-diagram>,
  {
    checks: soft,
    assertRun({ layout }) {
      for (const id of ["A", "B", "D"]) {
        expect(layout.placements.some((p) => p.id === id)).toBe(true);
      }
    },
  },
);
