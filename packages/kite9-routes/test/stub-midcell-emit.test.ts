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

  it("uses perimeter edge cells for multi-cell spans", () => {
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
    const left = graph.hubs.find(
      (h) => h.onId === "g" && h.edge === Direction.LEFT,
    )!;
    const right = graph.hubs.find(
      (h) => h.onId === "g" && h.edge === Direction.RIGHT,
    )!;
    const up = graph.hubs.find(
      (h) => h.onId === "g" && h.edge === Direction.UP,
    )!;
    const down = graph.hubs.find(
      (h) => h.onId === "g" && h.edge === Direction.DOWN,
    )!;
    // H stubs emit row at mid of left/right edge; V stubs emit mid col on up/down
    expect(stubContentTrackIndex(left.stub, graph, layout)).toBe(1); // mid row
    expect(stubContentTrackIndex(right.stub, graph, layout)).toBe(1);
    expect(stubContentTrackIndex(up.stub, graph, layout)).toBe(1); // mid col
    expect(stubContentTrackIndex(down.stub, graph, layout)).toBe(1);
  });
});

describe("inflate stub mid-cell emit", () => {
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
