import { BorderTraversal, Direction } from "@kite9/css";
import type { Diagram, LayoutData, Rectangular } from "@kite9/model";
import { DiagramElementType, Layout } from "@kite9/model";
import { describe, expect, it } from "vitest";
import { stubContentTrackIndex } from "../src/inflate.js";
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

describe("multi-cell edge hubs (P01 shape)", () => {
  it("gives H two UP mid-cell hubs under A and B columns", () => {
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
        { id: "A", col: 1, row: 1 },
        { id: "B", col: 2, row: 1 },
        { id: "H", col: 1, row: 2, colEnd: 2 },
      ],
    };
    const diagram = mockDiagram([
      mockRect("A", BorderTraversal.PREVENT),
      mockRect("B", BorderTraversal.PREVENT),
      mockRect("H", BorderTraversal.PREVENT),
    ]);
    const graph = buildTrackGraph(diagram, layout);
    const hUp = graph.hubs
      .filter((h) => h.onId === "H" && h.edge === Direction.UP)
      .sort((a, b) => a.along - b.along);
    expect(hUp).toHaveLength(2);
    expect(hUp.map((h) => h.along)).toEqual([25, 75]);
    expect(
      hUp.map((h) => stubContentTrackIndex(h.stub, graph, layout)),
    ).toEqual([0, 1]);
  });
});
