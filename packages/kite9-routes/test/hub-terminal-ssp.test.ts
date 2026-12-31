import { BorderTraversal, Direction } from "@kite9/css";
import type { Diagram, LayoutData, Rectangular } from "@kite9/model";
import { DiagramElementType, Layout } from "@kite9/model";
import { describe, expect, it } from "vitest";
import { shortestPath } from "../src/routing/ssp.js";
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

/** Mini layout akin to test_03_03: links at (6,1), one at (3,3) inside b1. */
function outsideToInsideLayout(): LayoutData {
  return {
    grid: { contentCols: 6, contentRows: 4 },
    sizing: {
      grid: {
        minCol: 40,
        minRow: 40,
        contentColSizes: [10, 40, 12, 10, 40, 40],
        contentRowSizes: [40, 12, 40, 12],
        colSizes: [10, 40, 12, 10, 40, 40],
        rowSizes: [40, 12, 40, 12],
      },
      elements: [
        { id: "one", margin: { top: 10, right: 10, bottom: 10, left: 10 } },
        { id: "links", margin: { top: 10, right: 10, bottom: 10, left: 10 } },
      ],
    },
    contradictions: {},
    placements: [
      { id: "one", col: 2, row: 3 },
      { id: "b1", col: 1, row: 2, colEnd: 3, rowEnd: 4 },
      { id: "links", col: 5, row: 1 },
    ],
  };
}

describe("hub terminalIntersection", () => {
  it("links the glyph-side terminal to the facing junction along the stub", () => {
    const layout = outsideToInsideLayout();
    const diagram = mockDiagram([
      mockRect("one", BorderTraversal.PREVENT),
      mockRect("b1", BorderTraversal.ALWAYS),
      mockRect("links", BorderTraversal.PREVENT),
    ]);
    const graph = buildTrackGraph(diagram, layout);
    const linksDown = graph.hubs.find(
      (h) => h.onId === "links" && h.edge === Direction.DOWN,
    )!;
    expect(linksDown.terminalIntersection).toBeTruthy();
    expect(linksDown.terminalIntersection.id).toContain("|terminal");
    expect(linksDown.intersection.id).toContain("|junction");

    const stub = linksDown.stub;
    const term = linksDown.terminalIntersection;
    const junc = linksDown.intersection;
    const alongStub =
      stub.axis === "v" ? term.alongV : term.alongH;
    expect(alongStub).toContain(junc);
  });

  it("SSP path from links↓ to one prefers continuing on the stub (one L)", () => {
    const layout = outsideToInsideLayout();
    const diagram = mockDiagram([
      mockRect("one", BorderTraversal.PREVENT),
      mockRect("b1", BorderTraversal.ALWAYS),
      mockRect("links", BorderTraversal.PREVENT),
    ]);
    const graph = buildTrackGraph(diagram, layout);
    const starts = graph.hubs.filter((h) => h.onId === "links");
    const ends = graph.hubs.filter((h) => h.onId === "one");
    const path = shortestPath(starts, ends);
    expect(path).toBeTruthy();
    expect(path!.start.edge).toBe(Direction.DOWN);
    // First hop: terminal → junction along stub (costed leave).
    expect(path!.steps[0]!.intersection).toBe(path!.start.terminalIntersection);
    expect(path!.steps[1]!.intersection).toBe(path!.start.intersection);
    expect(path!.steps[1]!.along).toBe(path!.start.stub);
    // Should not turn onto the facing seam as the immediate second move after
    // reaching the junction if continuing down the stub is cheaper overall.
    const afterJunction = path!.steps[2];
    if (afterJunction?.along) {
      // Continuing on stub means via still stub, or next is still on stub axis.
      const leftFacingImmediately =
        afterJunction.along === path!.start.intersection.h ||
        afterJunction.along === path!.start.intersection.v;
      const continuedOnStub = afterJunction.along === path!.start.stub;
      // Prefer stub-continue (Path B style) over immediate facing turn (Path A).
      expect(continuedOnStub || !leftFacingImmediately).toBe(true);
      expect(continuedOnStub).toBe(true);
    }
  });

  it("does not travel along a foreign PREVENT stub (perimeter permeability)", () => {
    const layout: LayoutData = {
      grid: { contentCols: 4, contentRows: 3 },
      sizing: {
        grid: {
          minCol: 40,
          minRow: 40,
          contentColSizes: [40, 40, 40, 40],
          contentRowSizes: [40, 40, 40],
          colSizes: [40, 40, 40, 40],
          rowSizes: [40, 40, 40],
        },
        elements: [],
      },
      contradictions: {},
      placements: [
        { id: "a", col: 1, row: 2 },
        { id: "b", col: 2, row: 1, colEnd: 3, rowEnd: 2 },
        { id: "c", col: 4, row: 2 },
      ],
    };
    const diagram = mockDiagram([
      mockRect("a", BorderTraversal.PREVENT),
      mockRect("b", BorderTraversal.PREVENT),
      mockRect("c", BorderTraversal.PREVENT),
    ]);
    const graph = buildTrackGraph(diagram, layout);
    const starts = graph.hubs.filter((h) => h.onId === "a");
    const ends = graph.hubs.filter((h) => h.onId === "c");
    const path = shortestPath(starts, ends);
    expect(path).toBeTruthy();
    for (const step of path!.steps) {
      if (step.along?.kind === "stub") {
        expect(step.along.id.startsWith("b__")).toBe(false);
      }
    }
  });
});
