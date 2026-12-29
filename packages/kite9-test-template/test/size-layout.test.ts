import { Layout, type Diagram, type DiagramElement, type LayoutData } from "@kite9/model";
import { sizeLayout } from "@kite9/templating";
import { describe, expect, it } from "vitest";

const MARGIN = { top: 10, right: 10, bottom: 10, left: 10 };

function glyph(id: string): DiagramElement {
  return {
    getID: () => id,
    getContents: () => [],
    getMargin: () => 10,
    el: { style: { width: "60px", height: "40px" } },
  } as unknown as DiagramElement;
}

function diagramOf(children: DiagramElement[]): Diagram {
  return {
    getID: () => "diagram",
    getContents: () => children,
    el: { style: { minWidth: "480px", minHeight: "120px" } },
  } as unknown as Diagram;
}

describe("sizeLayout", () => {
  it("keeps authored glyph size and spreads diagram minimums across tracks", () => {
    const positioned: LayoutData = {
      grid: { contentCols: 3, contentRows: 1 },
      placements: [
        { id: "a", col: 1, row: 1 },
        { id: "b", col: 2, row: 1 },
        { id: "c", col: 3, row: 1 },
      ],
      contradictions: {},
    };
    const sized = sizeLayout(diagramOf([glyph("a"), glyph("b"), glyph("c")]), positioned, {
      measure: () => ({ w: 1, h: 1 }),
    });

    expect(sized.sizing?.elements.map((e) => e.size)).toEqual([
      { w: 60, h: 40 },
      { w: 60, h: 40 },
      { w: 60, h: 40 },
    ]);
    expect(sized.sizing?.elements[0]?.margin).toEqual(MARGIN);
    expect(sized.sizing?.grid.minWidth).toBe(480);
    expect(sized.sizing?.grid.minHeight).toBe(120);
    expect(sized.sizing?.grid.contentColSizes).toEqual([160, 160, 160]);
    expect(sized.sizing?.grid.contentRowSizes).toEqual([120]);
    expect(sized.sizing?.grid.colSizes).toEqual([160, 160, 160]);
    expect(sized.placements[0]).toEqual({ id: "a", col: 1, row: 1 });
  });

  it("inserts a margin track and a padding track around each nested container", () => {
    const chrome = [10, 12, 10, 12];
    const nest = (outer: string, inner: string, glyph: string, w: string) =>
      frame(outer, Layout.DOWN, [
        frame(inner, Layout.DOWN, [glyphBox(glyph, w, "41px")]),
      ]);
    const positioned: LayoutData = {
      grid: { contentCols: 2, contentRows: 1 },
      placements: [
        { id: "b", col: 1, row: 1 },
        { id: "inner2", col: 1, row: 1 },
        { id: "outer2", col: 1, row: 1 },
        { id: "a", col: 2, row: 1 },
        { id: "inner1", col: 2, row: 1 },
        { id: "outer1", col: 2, row: 1 },
      ],
      contradictions: {},
    };
    const sized = sizeLayout(
      {
        getID: () => "diagram",
        getLayout: () => Layout.LEFT,
        getContents: () => [
          nest("outer1", "inner1", "a", "34px"),
          nest("outer2", "inner2", "b", "35px"),
        ],
        getMargin: () => 0,
        getPadding: () => 0,
        el: { style: {} },
      } as unknown as Diagram,
      positioned,
      { measure: () => ({ w: 1, h: 1 }) },
    );

    const side = (glyph: number) => [...chrome, glyph, ...[...chrome].reverse()];
    expect(sized.grid).toEqual({ contentCols: 18, contentRows: 9 });
    expect(sized.sizing?.grid.contentColSizes).toEqual([
      ...side(55),
      ...side(54),
    ]);
    expect(sized.sizing?.grid.contentRowSizes).toEqual(side(61));
    expect(sized.placements).toEqual(
      expect.arrayContaining([
        { id: "b", col: 5, row: 5 },
        { id: "inner2", col: 4, row: 4, colEnd: 6, rowEnd: 6 },
        { id: "outer2", col: 2, row: 2, colEnd: 8, rowEnd: 8 },
        { id: "a", col: 14, row: 5 },
        { id: "inner1", col: 13, row: 4, colEnd: 15, rowEnd: 6 },
        { id: "outer1", col: 11, row: 2, colEnd: 17, rowEnd: 8 },
      ]),
    );
    expect(sized.sizing?.elements.find((e) => e.id === "outer1")?.margin).toBeUndefined();
    expect(sized.sizing?.elements.find((e) => e.id === "a")?.size).toEqual({
      w: 34,
      h: 41,
    });
  });

  it("keeps a grid item spanning the cells it occupies", () => {
    const item = (id: string): DiagramElement =>
      ({
        getID: () => id,
        getContents: () => [],
        getMargin: () => 0,
        getPadding: () => 0,
        el: { style: { width: "40px", height: "40px" } },
      }) as unknown as DiagramElement;
    const positioned: LayoutData = {
      grid: { contentCols: 3, contentRows: 3 },
      placements: [
        { id: "a", col: 1, row: 1, colEnd: 2 },
        { id: "b", col: 3, row: 1, rowEnd: 2 },
        { id: "c", col: 1, row: 2, rowEnd: 3 },
        { id: "d", col: 2, row: 3 },
      ],
      contradictions: {},
    };
    const sized = sizeLayout(
      {
        getID: () => "diagram",
        getLayout: () => Layout.GRID,
        getContents: () => ["a", "b", "c", "d"].map(item),
        getMargin: () => 0,
        getPadding: () => 0,
        el: { style: {} },
      } as unknown as Diagram,
      positioned,
      { measure: () => ({ w: 40, h: 40 }) },
    );

    expect(sized.grid).toEqual({ contentCols: 3, contentRows: 3 });
    expect(sized.placements).toEqual([
      { id: "a", col: 1, row: 1, colEnd: 2 },
      { id: "b", col: 3, row: 1, rowEnd: 2 },
      { id: "c", col: 1, row: 2, rowEnd: 3 },
      { id: "d", col: 2, row: 3 },
    ]);
  });

  it("grows the tracks a spanning glyph covers instead of the first cell", () => {
    const item = (id: string, w: string, h: string): DiagramElement =>
      ({
        getID: () => id,
        getContents: () => [],
        getMargin: () => 0,
        getPadding: () => 0,
        el: { style: { width: w, height: h } },
      }) as unknown as DiagramElement;
    const grid = (children: DiagramElement[]): Diagram =>
      ({
        getID: () => "diagram",
        getLayout: () => Layout.GRID,
        getContents: () => children,
        getMargin: () => 0,
        getPadding: () => 0,
        el: { style: {} },
      }) as unknown as Diagram;

    const wide = sizeLayout(
      grid([item("wide", "100px", "40px"), item("left", "40px", "40px"), item("right", "40px", "40px")]),
      {
        grid: { contentCols: 2, contentRows: 2 },
        placements: [
          { id: "wide", col: 1, row: 1, colEnd: 2 },
          { id: "left", col: 1, row: 2 },
          { id: "right", col: 2, row: 2 },
        ],
        contradictions: {},
      },
      { measure: () => ({ w: 1, h: 1 }) },
    );
    expect(wide.sizing?.grid.contentColSizes).toEqual([50, 50]);
    expect(wide.placements).toEqual(
      expect.arrayContaining([{ id: "wide", col: 1, row: 1, colEnd: 2 }]),
    );

    const tall = sizeLayout(
      grid([item("tall", "40px", "100px"), item("top", "40px", "40px"), item("bottom", "40px", "40px")]),
      {
        grid: { contentCols: 2, contentRows: 2 },
        placements: [
          { id: "tall", col: 1, row: 1, rowEnd: 2 },
          { id: "top", col: 2, row: 1 },
          { id: "bottom", col: 2, row: 2 },
        ],
        contradictions: {},
      },
      { measure: () => ({ w: 1, h: 1 }) },
    );
    expect(tall.sizing?.grid.contentRowSizes).toEqual([50, 50]);
    expect(tall.placements).toEqual(
      expect.arrayContaining([{ id: "tall", col: 1, row: 1, rowEnd: 2 }]),
    );
  });

  it("lets a neighbor cover every track a nested stack subdivides", () => {
    const positioned: LayoutData = {
      grid: { contentCols: 2, contentRows: 2 },
      placements: [
        { id: "a", col: 1, row: 1 },
        { id: "b", col: 1, row: 2 },
        { id: "stack", col: 1, row: 1, rowEnd: 2 },
        { id: "side", col: 2, row: 1, rowEnd: 2 },
      ],
      contradictions: {},
    };
    const sized = sizeLayout(
      {
        getID: () => "diagram",
        getLayout: () => Layout.GRID,
        getContents: () => [
          frame("stack", Layout.DOWN, [
            glyphBox("a", "40px", "40px"),
            glyphBox("b", "40px", "40px"),
          ]),
          glyphBox("side", "40px", "40px"),
        ],
        getMargin: () => 0,
        getPadding: () => 0,
        el: { style: {} },
      } as unknown as Diagram,
      positioned,
      { measure: () => ({ w: 1, h: 1 }) },
    );

    expect(sized.grid).toEqual({ contentCols: 6, contentRows: 6 });
    expect(sized.sizing?.grid.contentRowSizes).toEqual([10, 12, 60, 60, 12, 10]);
    expect(sized.placements).toEqual(
      expect.arrayContaining([
        { id: "a", col: 3, row: 3 },
        { id: "b", col: 3, row: 4 },
        { id: "stack", col: 2, row: 2, colEnd: 4, rowEnd: 5 },
        { id: "side", col: 6, row: 3, rowEnd: 4 },
      ]),
    );
  });

  it("stretches a down-stack sibling across a nested left row", () => {
    const positioned: LayoutData = {
      grid: { contentCols: 2, contentRows: 2 },
      placements: [
        { id: "b", col: 1, row: 1 },
        { id: "a", col: 2, row: 1 },
        { id: "row", col: 1, row: 1, colEnd: 2 },
        { id: "c", col: 1, row: 2, colEnd: 2 },
      ],
      contradictions: {},
    };
    const sized = sizeLayout(
      {
        getID: () => "diagram",
        getLayout: () => Layout.DOWN,
        getContents: () => [
          frame("row", Layout.LEFT, [
            glyphBox("a", "34px", "41px"),
            glyphBox("b", "35px", "41px"),
          ]),
          glyphBox("c", "34px", "41px"),
        ],
        getMargin: () => 0,
        getPadding: () => 0,
        el: { style: {} },
      } as unknown as Diagram,
      positioned,
      { measure: () => ({ w: 1, h: 1 }) },
    );

    expect(sized.grid).toEqual({ contentCols: 6, contentRows: 6 });
    expect(sized.sizing?.grid.contentColSizes).toEqual([10, 12, 55, 54, 12, 10]);
    expect(sized.placements).toEqual(
      expect.arrayContaining([
        { id: "b", col: 3, row: 3 },
        { id: "a", col: 4, row: 3 },
        { id: "row", col: 2, row: 2, colEnd: 5, rowEnd: 4 },
        { id: "c", col: 3, row: 6, colEnd: 4 },
      ]),
    );
  });

  it("places a container from its contents when the container has no RHD cell", () => {
    const positioned: LayoutData = {
      grid: { contentCols: 3, contentRows: 3 },
      placements: [
        { id: "A", col: 1, row: 1 },
        { id: "B", col: 2, row: 1, colEnd: 3, rowEnd: 2 },
        { id: "X", col: 3, row: 3 },
      ],
      contradictions: {},
    };
    const sized = sizeLayout(
      {
        getID: () => "diagram",
        getContents: () => [
          frame("C", Layout.RIGHT, [
            glyphBox("A", "36px", "41px"),
            glyphBox("B", "35px", "41px"),
          ]),
          glyphBox("X", "36px", "41px"),
        ],
        getMargin: () => 0,
        getPadding: () => 0,
        el: { style: {} },
      } as unknown as Diagram,
      positioned,
      { measure: () => ({ w: 1, h: 1 }) },
    );

    const cell = (id: string) => {
      const p = sized.placements.find((item) => item.id === id);
      expect(p && "row" in p, id).toBe(true);
      return p as { col: number; row: number; colEnd?: number; rowEnd?: number };
    };
    const a = cell("A");
    const b = cell("B");
    const c = cell("C");
    const x = cell("X");
    expect(a.row).toBeLessThanOrEqual(b.rowEnd ?? b.row);
    expect(b.rowEnd ?? b.row, "B stays above X").toBeLessThan(x.row);
    expect(c.row).toBeLessThanOrEqual(a.row);
    expect(c.rowEnd ?? c.row, "C wraps B").toBeGreaterThanOrEqual(b.rowEnd ?? b.row);
    expect(c.rowEnd ?? c.row, "C stays above X").toBeLessThan(x.row);
    expect(
      Math.max(b.col, x.col),
      "X shares a column with B",
    ).toBeLessThanOrEqual(Math.min(b.colEnd ?? b.col, x.colEnd ?? x.col));
  });

  it("splits a spanning row's tracks so bl|br stay under each half", () => {
    const positioned: LayoutData = {
      grid: { contentCols: 2, contentRows: 2 },
      placements: [
        { id: "b", col: 1, row: 1 },
        { id: "a", col: 2, row: 1 },
        { id: "row", col: 1, row: 1, colEnd: 2 },
        { id: "bl", col: 1, row: 2 },
        { id: "br", col: 2, row: 2 },
      ],
      contradictions: {},
    };
    const sized = sizeLayout(
      {
        getID: () => "diagram",
        getLayout: () => Layout.GRID,
        getContents: () => [
          frame("row", Layout.LEFT, [
            glyphBox("a", "34px", "41px"),
            glyphBox("b", "35px", "41px"),
          ]),
          glyphBox("bl", "38px", "41px"),
          glyphBox("br", "40px", "41px"),
        ],
        getMargin: () => 0,
        getPadding: () => 0,
        el: { style: {} },
      } as unknown as Diagram,
      positioned,
      { measure: () => ({ w: 1, h: 1 }) },
    );

    expect(sized.grid).toEqual({ contentCols: 6, contentRows: 6 });
    expect(sized.sizing?.grid.contentColSizes).toEqual([10, 12, 58, 60, 12, 10]);
    expect(sized.placements).toEqual(
      expect.arrayContaining([
        { id: "b", col: 3, row: 3 },
        { id: "a", col: 4, row: 3 },
        { id: "row", col: 2, row: 2, colEnd: 5, rowEnd: 4 },
        { id: "bl", col: 3, row: 6 },
        { id: "br", col: 4, row: 6 },
      ]),
    );
  });
});

function glyphBox(id: string, w: string, h: string): DiagramElement {
  return {
    getID: () => id,
    getContents: () => [],
    getMargin: () => 10,
    getPadding: () => 0,
    el: { style: { width: w, height: h } },
  } as unknown as DiagramElement;
}

function frame(
  id: string,
  layout: Layout,
  children: DiagramElement[],
): DiagramElement {
  return {
    getID: () => id,
    getLayout: () => layout,
    getContents: () => children,
    getMargin: () => 10,
    getPadding: () => 12,
    el: { style: {} },
  } as unknown as DiagramElement;
}
