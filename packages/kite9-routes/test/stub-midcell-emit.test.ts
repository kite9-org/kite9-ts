import { BorderTraversal, Direction } from "@kite9/css";
import type { Diagram, LayoutData, Rectangular } from "@kite9/model";
import { DiagramElementType, Layout } from "@kite9/model";
import { describe, expect, it } from "vitest";
import {
  inflateLayout,
  stubContentTrackIndex,
} from "../src/inflate.js";
import { buildTrackGraph } from "../src/track-graph.js";

function mockRect(
  id: string,
  traversal: BorderTraversal,
  contents: Rectangular[] = [],
): Rectangular {
  return {
    getID: () => id,
    getType: () => DiagramElementType.CONNECTED_RECTANGULAR,
    getParent: () => null,
    getDepth: () => 1,
    getContainer: () => null,
    getContents: () => contents,
    addTemporaryContent: () => {},
    getTraversalRule: () => traversal,
    getLayout: () => (contents.length ? Layout.RIGHT : null),
    getGridColumns: () => 0,
    getGridRows: () => 0,
    deepContains: () => false,
    getRenderingInformation: () => ({}) as never,
    getContainerPosition: () => null,
    compareTo: () => 0,
  } as unknown as Rectangular;
}

function mockDiagram(children: Rectangular[]): Diagram {
  const root = mockRect("diagram", BorderTraversal.ALWAYS, children);
  return {
    ...root,
    getType: () => DiagramElementType.DIAGRAM,
    getConnectionsFor: () => [],
  } as unknown as Diagram;
}

describe("stubContentTrackIndex", () => {
  it("returns edge-cell content-track index for the stub owner", () => {
    const layout: LayoutData = {
      grid: { contentCols: 2, contentRows: 2 },
      sizing: {
        grid: {
          minCol: 40,
          minRow: 40,
          contentColSizes: [40, 40],
          contentRowSizes: [40, 40],
          colSizes: [40, 40],
          rowSizes: [40, 40],
        },
        elements: [],
      },
      contradictions: {},
      placements: [
        { id: "a", col: 1, row: 1 },
        { id: "b", col: 2, row: 2 },
      ],
    };
    const diagram = mockDiagram([
      mockRect("a", BorderTraversal.PREVENT),
      mockRect("b", BorderTraversal.PREVENT),
    ]);
    const graph = buildTrackGraph(diagram, layout);
    const bUp = graph.hubs.find(
      (h) => h.onId === "b" && h.edge === Direction.UP,
    )!;
    expect(stubContentTrackIndex(bUp.stub, graph, layout)).toBe(1); // col 2 → 0-based 1
    const aRight = graph.hubs.find(
      (h) => h.onId === "a" && h.edge === Direction.RIGHT,
    )!;
    expect(stubContentTrackIndex(aRight.stub, graph, layout)).toBe(0); // row 1 → 0
  });

  it("uses one mid-cell hub per content cell on multi-cell spans", () => {
    const layout: LayoutData = {
      grid: { contentCols: 3, contentRows: 3 },
      sizing: {
        grid: {
          minCol: 40,
          minRow: 40,
          contentColSizes: [40, 40, 40],
          contentRowSizes: [40, 40, 40],
          colSizes: [40, 40, 40],
          rowSizes: [40, 40, 40],
        },
        elements: [],
      },
      contradictions: {},
      placements: [{ id: "g", col: 1, row: 1, colEnd: 3, rowEnd: 3 }],
    };
    const diagram = mockDiagram([mockRect("g", BorderTraversal.PREVENT)]);
    const graph = buildTrackGraph(diagram, layout);
    const left = graph.hubs
      .filter((h) => h.onId === "g" && h.edge === Direction.LEFT)
      .sort((a, b) => a.along - b.along);
    const right = graph.hubs
      .filter((h) => h.onId === "g" && h.edge === Direction.RIGHT)
      .sort((a, b) => a.along - b.along);
    const up = graph.hubs
      .filter((h) => h.onId === "g" && h.edge === Direction.UP)
      .sort((a, b) => a.along - b.along);
    const down = graph.hubs
      .filter((h) => h.onId === "g" && h.edge === Direction.DOWN)
      .sort((a, b) => a.along - b.along);
    expect(left).toHaveLength(3);
    expect(right).toHaveLength(3);
    expect(up).toHaveLength(3);
    expect(down).toHaveLength(3);
    expect(left.map((h) => stubContentTrackIndex(h.stub, graph, layout))).toEqual([
      0, 1, 2,
    ]);
    expect(up.map((h) => stubContentTrackIndex(h.stub, graph, layout))).toEqual([
      0, 1, 2,
    ]);
  });
});

describe("inflate stub mid-cell emit", () => {
  it("does not emit glyph-side terminals (leave along stub, not along edge)", () => {
    const layout: LayoutData = {
      grid: { contentCols: 2, contentRows: 2 },
      sizing: {
        grid: {
          minCol: 40,
          minRow: 40,
          contentColSizes: [40, 40],
          contentRowSizes: [80, 40],
          colSizes: [40, 40],
          rowSizes: [80, 40],
        },
        elements: [],
      },
      contradictions: {},
      // Tall A so a mid hub at along=50 is off the stub row centre.
      placements: [
        { id: "a", col: 1, row: 1, rowEnd: 2 },
        { id: "b", col: 2, row: 1 },
      ],
    };
    const diagram = mockDiagram([
      mockRect("a", BorderTraversal.PREVENT),
      mockRect("b", BorderTraversal.PREVENT),
    ]);
    const graph = buildTrackGraph(diagram, layout);
    const aRight = graph.hubs
      .filter((h) => h.onId === "a" && h.edge === Direction.RIGHT)
      .sort((a, b) => a.along - b.along)[0]!;
    const bLeft = graph.hubs.find(
      (h) => h.onId === "b" && h.edge === Direction.LEFT,
    )!;
    const { layout: inflated } = inflateLayout(graph, [
      {
        id: "ab",
        start: aRight,
        end: bLeft,
        steps: [
          { intersection: aRight.terminalIntersection, along: null },
          { intersection: aRight.intersection, along: aRight.stub },
          { intersection: bLeft.intersection, along: aRight.intersection.v },
          { intersection: bLeft.terminalIntersection, along: bLeft.stub },
        ],
        lanePx: 40,
      },
    ]);
    const route = inflated.routes["ab"]!.route;
    // First vertex must be the facing V seam (out along stub), not a lone {yi}
    // from the terminal that would paint down A's right edge.
    expect(route[0]).toMatchObject({ xi: expect.any(Number) });
    expect(route.some((v) => v.track?.includes("terminal"))).toBe(false);
  });

  it("emits owner content {xi} on arrival up-stub junction", () => {
    const layout: LayoutData = {
      grid: { contentCols: 2, contentRows: 2 },
      sizing: {
        grid: {
          minCol: 40,
          minRow: 40,
          contentColSizes: [40, 40],
          contentRowSizes: [40, 40],
          colSizes: [40, 40],
          rowSizes: [40, 40],
        },
        elements: [],
      },
      contradictions: {},
      placements: [
        { id: "a", col: 1, row: 1 },
        { id: "b", col: 2, row: 2 },
      ],
    };
    const diagram = mockDiagram([
      mockRect("a", BorderTraversal.PREVENT),
      mockRect("b", BorderTraversal.PREVENT),
    ]);
    const graph = buildTrackGraph(diagram, layout);
    const aDown = graph.hubs.find(
      (h) => h.onId === "a" && h.edge === Direction.DOWN,
    )!;
    const bUp = graph.hubs.find(
      (h) => h.onId === "b" && h.edge === Direction.UP,
    )!;

    const { layout: inflated } = inflateLayout(graph, [
      {
        id: "l1",
        start: aDown,
        end: bUp,
        steps: [
          { intersection: aDown.intersection, along: null },
          { intersection: bUp.intersection, along: bUp.stub },
        ],
        lanePx: 40,
      },
    ]);

    const route = inflated.routes["l1"]!;
    const bPlacement = inflated.placements.find((p) => p.id === "b")!;
    expect("col" in bPlacement).toBe(true);
    const expectedXi = ("col" in bPlacement ? bPlacement.col : 2) - 1;
    expect(route.route.some((v) => "xi" in v && v.xi === expectedXi)).toBe(
      true,
    );
    // Arrival also emits facing H seam (not stub-only yi-less).
    expect(route.route.some((v) => "yi" in v)).toBe(true);
    // Debug compaction labels on vertices
    expect(
      route.route.every((v) => typeof v.track === "string" && v.track.length > 0),
    ).toBe(true);
  });
});
