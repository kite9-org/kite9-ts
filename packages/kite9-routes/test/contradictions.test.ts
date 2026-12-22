/**
 * Routes merges into LayoutData.contradictions without importing layout.
 */

import { BorderTraversal, Direction } from "@kite9/css";
import type { Diagram, LayoutData, Rectangular } from "@kite9/model";
import { DiagramElementType, Layout } from "@kite9/model";
import { describe, expect, it } from "vitest";
import { routeConnectionsWithGraph } from "../src/route-connections.js";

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

function mockDiagram(
  children: Rectangular[],
  connections: {
    id: string;
    from: string;
    to: string;
    drawDirection: Direction | null;
  }[] = [],
): Diagram {
  const byId = new Map(children.map((c) => [c.getID(), c]));
  const conns = connections.map((spec) => {
    const from = byId.get(spec.from)!;
    const to = byId.get(spec.to)!;
    return {
      getID: () => spec.id,
      getType: () => DiagramElementType.CONNECTION,
      getParent: () => null,
      getDepth: () => 1,
      getContainer: () => null,
      getRenderingInformation: () => ({ rendered: true }) as never,
      compareTo: () => 0,
      getFrom: () => from,
      getTo: () => to,
      otherEnd: (end: unknown) => (end === from ? to : from),
      meets: () => false,
      getDrawDirection: () => spec.drawDirection,
      getDrawDirectionFrom: () => spec.drawDirection,
      getFromDecoration: () => null as never,
      getToDecoration: () => null as never,
      getDecorationForEnd: () => null as never,
      getFromLabel: () => null,
      getToLabel: () => null,
      getRank: () => 0,
      getMargin: () => 0,
      getPadding: () => 0,
      getLinks: () => [],
    };
  });

  const root = mockRect("diagram", BorderTraversal.ALWAYS, children);
  return {
    ...root,
    getType: () => DiagramElementType.DIAGRAM,
    getContents: () => [...children, ...(conns as unknown as Rectangular[])],
    getConnectionsFor: () => conns as never,
  } as unknown as Diagram;
}

function twoGlyphLayout(): LayoutData {
  return {
    grid: { contentCols: 2, contentRows: 1 },
    sizing: {
      grid: {
        minCol: 40,
        minRow: 40,
        contentColSizes: [40, 40],
        contentRowSizes: [40],
        colSizes: [40, 40],
        rowSizes: [40],
      },
      elements: [
        { id: "a", margin: { top: 0, right: 0, bottom: 0, left: 0 } },
        { id: "b", margin: { top: 0, right: 0, bottom: 0, left: 0 } },
      ],
    },
    contradictions: { prior: { rendered: true } },
    placements: [
      { id: "a", col: 1, row: 1 },
      { id: "b", col: 2, row: 1 },
    ],
  };
}

describe("routeConnections contradictions", () => {
  it("preserves layout contradictions and routes a directed link", () => {
    const layout = twoGlyphLayout();
    const diagram = mockDiagram(
      [
        mockRect("a", BorderTraversal.PREVENT),
        mockRect("b", BorderTraversal.PREVENT),
      ],
      [{ id: "l1", from: "a", to: "b", drawDirection: Direction.RIGHT }],
    );

    const { layout: out } = routeConnectionsWithGraph(diagram, layout);

    expect(out.contradictions.prior).toEqual({ rendered: true });
    expect(out.routes?.l1).toBeTruthy();
    // Straight side-by-side directed link must not be contradicted.
    expect(out.contradictions.l1).toBeUndefined();
  });

  it("flags when no terminals exist for a connection", () => {
    const layout: LayoutData = {
      grid: { contentCols: 1, contentRows: 1 },
      sizing: {
        grid: {
          minCol: 40,
          minRow: 40,
          contentColSizes: [40],
          contentRowSizes: [40],
          colSizes: [40],
          rowSizes: [40],
        },
        elements: [],
      },
      contradictions: {},
      placements: [],
    };
    const orphan = mockRect("ghost", BorderTraversal.PREVENT);
    const diagram = mockDiagram([orphan], [
      {
        id: "missing",
        from: "ghost",
        to: "ghost",
        drawDirection: Direction.RIGHT,
      },
    ]);
    // ghost is in diagram but not in placements → no hubs / rects.
    const { layout: out } = routeConnectionsWithGraph(diagram, layout);
    expect(out.contradictions.missing).toEqual({ rendered: true });
  });

  it("flags a directed link that must turn around another glyph", () => {
    // two — meets — one — three, all on one row; meets→three RIGHT must bend.
    const layout: LayoutData = {
      grid: { contentCols: 4, contentRows: 1 },
      sizing: {
        grid: {
          minCol: 40,
          minRow: 40,
          contentColSizes: [40, 40, 40, 40],
          contentRowSizes: [40],
          colSizes: [40, 40, 40, 40],
          rowSizes: [40],
        },
        elements: [
          { id: "meets", margin: { top: 10, right: 10, bottom: 10, left: 10 } },
          { id: "one", margin: { top: 10, right: 10, bottom: 10, left: 10 } },
          { id: "three", margin: { top: 10, right: 10, bottom: 10, left: 10 } },
        ],
      },
      contradictions: {},
      placements: [
        { id: "meets", col: 1, row: 1 },
        { id: "one", col: 2, row: 1 },
        { id: "three", col: 4, row: 1 },
      ],
    };
    const diagram = mockDiagram(
      [
        mockRect("meets", BorderTraversal.PREVENT),
        mockRect("one", BorderTraversal.PREVENT),
        mockRect("three", BorderTraversal.PREVENT),
      ],
      [
        {
          id: "l3",
          from: "meets",
          to: "three",
          drawDirection: Direction.RIGHT,
        },
      ],
    );
    const { layout: out } = routeConnectionsWithGraph(diagram, layout);
    expect(out.routes?.l3).toBeTruthy();
    expect(out.contradictions.l3).toEqual({ rendered: true });
  });
});
