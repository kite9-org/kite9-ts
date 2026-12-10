import { BorderTraversal, Direction } from "@kite9/css";
import type { Diagram, LayoutData, Rectangular } from "@kite9/model";
import { DiagramElementType, Layout } from "@kite9/model";
import { describe, expect, it } from "vitest";
import { buildTrackGraph } from "../src/track-graph.js";
import {
  buildTraversalTables,
  canTraverseHorizontal,
  canTraverseVertical,
} from "../src/traversal-tables.js";

type TraversalMap = Partial<Record<Direction, BorderTraversal>>;

function mockRect(
  id: string,
  traversal: TraversalMap | BorderTraversal,
  contents: Rectangular[] = [],
): Rectangular {
  const rule =
    typeof traversal === "string"
      ? () => traversal
      : (d: Direction) => traversal[d] ?? BorderTraversal.ALWAYS;

  return {
    getID: () => id,
    getType: () => DiagramElementType.CONNECTED_RECTANGULAR,
    getParent: () => null,
    getDepth: () => 1,
    getContainer: () => null,
    getContents: () => contents,
    addTemporaryContent: () => {},
    getTraversalRule: rule,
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

describe("buildTraversalTables", () => {
  it("marks PREVENT glyph cells blocked; empty and ALWAYS container stay open", () => {
    // 3×2 grid: glyph at (1,1), empty (2,1), container span (3,1)-(3,2) ALWAYS
    const layout: LayoutData = {
      grid: { contentCols: 3, contentRows: 2 },
      sizing: {
        grid: {
          minCol: 40,
          minRow: 40,
          contentColSizes: [40, 40, 40],
          contentRowSizes: [40, 40],
          colSizes: [40, 40, 40],
          rowSizes: [40, 40],
        },
        elements: [],
      },
      contradictions: {},
      placements: [
        { id: "g1", col: 1, row: 1 },
        { id: "c1", col: 3, row: 1, colEnd: 3, rowEnd: 2 },
      ],
    };

    const diagram = mockDiagram([
      mockRect("g1", BorderTraversal.PREVENT),
      mockRect("c1", BorderTraversal.ALWAYS),
    ]);

    const tables = buildTraversalTables(diagram, layout);

    // Glyph: all four PREVENT borders clear H and V on its cell
    expect(canTraverseHorizontal(tables, 1, 1)).toBe(false);
    expect(canTraverseVertical(tables, 1, 1)).toBe(false);

    // Empty cell
    expect(canTraverseHorizontal(tables, 2, 1)).toBe(true);
    expect(canTraverseVertical(tables, 2, 1)).toBe(true);
    expect(canTraverseHorizontal(tables, 2, 2)).toBe(true);
    expect(canTraverseVertical(tables, 2, 2)).toBe(true);

    // ALWAYS container — still open
    expect(canTraverseHorizontal(tables, 3, 1)).toBe(true);
    expect(canTraverseVertical(tables, 3, 1)).toBe(true);
    expect(canTraverseHorizontal(tables, 3, 2)).toBe(true);
    expect(canTraverseVertical(tables, 3, 2)).toBe(true);
  });

  it("LEFT PREVENT clears horizontal for the whole multi-cell span (solid body)", () => {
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
      placements: [{ id: "g", col: 1, row: 1, colEnd: 2, rowEnd: 1 }],
    };

    const diagram = mockDiagram([
      mockRect("g", {
        [Direction.LEFT]: BorderTraversal.PREVENT,
        [Direction.RIGHT]: BorderTraversal.ALWAYS,
        [Direction.UP]: BorderTraversal.ALWAYS,
        [Direction.DOWN]: BorderTraversal.ALWAYS,
      }),
    ]);

    const tables = buildTraversalTables(diagram, layout);

    // Solid body: LEFT PREVENT clears H across the full span
    expect(canTraverseHorizontal(tables, 1, 1)).toBe(false);
    expect(canTraverseHorizontal(tables, 2, 1)).toBe(false);
    expect(canTraverseVertical(tables, 1, 1)).toBe(true);
    expect(canTraverseVertical(tables, 2, 1)).toBe(true);
  });

  it("multi-cell PREVENT clears H and V for every cell in the span", () => {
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
      placements: [{ id: "g", col: 1, row: 1, colEnd: 2, rowEnd: 2 }],
    };

    const diagram = mockDiagram([
      mockRect("g", BorderTraversal.PREVENT),
    ]);

    const tables = buildTraversalTables(diagram, layout);

    for (const col of [1, 2]) {
      for (const row of [1, 2]) {
        expect(canTraverseHorizontal(tables, col, row)).toBe(false);
        expect(canTraverseVertical(tables, col, row)).toBe(false);
      }
    }
    expect(canTraverseHorizontal(tables, 3, 1)).toBe(true);
    expect(canTraverseVertical(tables, 3, 3)).toBe(true);
  });
});

describe("internal seams through multi-cell PREVENT", () => {
  it("punches V seams between cells so interior row coverage is gone", () => {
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

    // Internal V seam after=1 (between col 1 and 2) and after=2 (between 2 and 3)
    const v1 = graph.tracks.find(
      (t) => t.kind === "seam" && t.axis === "v" && t.after === 1,
    )!;
    const v2 = graph.tracks.find(
      (t) => t.kind === "seam" && t.axis === "v" && t.after === 2,
    )!;
    // Interior rows 1..2 punched; perimeter row 3 kept for bottom edge
    const covers = (t: typeof v1, row: number) =>
      t.segments.some((s) => row >= s.from && row <= s.to);
    expect(covers(v1, 1)).toBe(false);
    expect(covers(v1, 2)).toBe(false);
    expect(covers(v1, 3)).toBe(true);
    expect(covers(v2, 1)).toBe(false);
    expect(covers(v2, 2)).toBe(false);
    expect(covers(v2, 3)).toBe(true);

    // Outer left seam after=0 is not internal — full coverage
    const v0 = graph.tracks.find(
      (t) => t.kind === "seam" && t.axis === "v" && t.after === 0,
    )!;
    expect(covers(v0, 1)).toBe(true);
    expect(covers(v0, 2)).toBe(true);
  });
});

describe("stub track ids", () => {
  it("assigns every stub after in 0..N as floor(alongKey*)", () => {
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
    const { contentCols, contentRows } = layout.grid;

    const stubs = graph.tracks.filter((t) => t.kind === "stub");
    expect(stubs.length).toBeGreaterThan(0);

    for (const stub of stubs) {
      expect(stub.after).toBeGreaterThanOrEqual(0);
      if (stub.axis === "h") {
        expect(stub.after).toBeLessThanOrEqual(contentRows);
      } else {
        expect(stub.after).toBeLessThanOrEqual(contentCols);
      }
    }

    for (const hub of graph.hubs) {
      const stub = hub.stub;
      if (stub.axis === "h") {
        expect(stub.after).toBe(Math.floor(hub.intersection.alongKeyV));
        expect(stub.after).toBeLessThanOrEqual(contentRows);
      } else {
        expect(stub.after).toBe(Math.floor(hub.intersection.alongKeyH));
        expect(stub.after).toBeLessThanOrEqual(contentCols);
      }
    }
  });
});
