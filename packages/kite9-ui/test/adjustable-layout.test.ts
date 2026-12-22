import type { LayoutData } from "@kite9/model";
import { describe, expect, it } from "vitest";
import { AdjustableLayout } from "../src/adjustable-layout/index.js";

function sized(
  cols: number[],
  rows: number[],
  elements: LayoutData["sizing"] extends infer S
    ? S extends { elements: infer E }
      ? E
      : never
    : never,
): NonNullable<LayoutData["sizing"]> {
  return {
    grid: {
      contentColSizes: [...cols],
      contentRowSizes: [...rows],
      colSizes: [...cols],
      rowSizes: [...rows],
      minCol: 40,
      minRow: 40,
    },
    elements,
  };
}

function sampleLayout(): LayoutData {
  return {
    grid: { contentCols: 2, contentRows: 1 },
    sizing: sized(
      [100, 80],
      [60],
      [
        { id: "a", size: { w: 100, h: 60 } },
        { id: "b", size: { w: 80, h: 50 } },
      ],
    ),
    placements: [
      { id: "a", col: 1, row: 1 },
      { id: "b", col: 2, row: 1 },
    ],
    contradictions: {},
    routes: {},
  };
}

function element(layout: AdjustableLayout, id: string) {
  return layout.sizing.elements.find((e) => e.id === id);
}

describe("AdjustableLayout", () => {
  it("grows/shrinks only occupied content tracks", () => {
    const layout = AdjustableLayout.from(sampleLayout());

    expect(layout.resizeElement("a", { w: 140, h: 90 })).toBe(true);
    expect(element(layout, "a")).toMatchObject({ size: { w: 140, h: 90 } });
    expect(layout.sizing.grid.contentColSizes[0]).toBe(140);
    expect(layout.sizing.grid.contentColSizes[1]).toBe(80);
    expect(layout.sizing.grid.contentRowSizes[0]).toBe(90);
    expect(layout.sizing.grid.colSizes).toEqual([140, 80]);
    expect(layout.sizing.grid.rowSizes).toEqual([90]);

    expect(layout.resizeElement("a", { w: 70, h: 45 })).toBe(true);
    expect(layout.sizing.grid.contentColSizes[0]).toBe(70);
    // Row held by b (h:50)
    expect(layout.sizing.grid.contentRowSizes[0]).toBe(50);
    expect(layout.sizing.grid.colSizes).toEqual([70, 80]);
  });

  it("growToFit expands parent without shrinking", () => {
    const layout = AdjustableLayout.from(sampleLayout());
    expect(layout.growToFit("a", { w: 90, h: 50 })).toBe(true);
    expect(element(layout, "a")).toMatchObject({ size: { w: 100, h: 60 } });
    expect(layout.growToFit("a", { w: 130, h: 60 })).toBe(true);
    expect(element(layout, "a")).toMatchObject({ size: { w: 130, h: 60 } });
    expect(layout.sizing.grid.contentColSizes[0]).toBe(130);
  });

  it("multi-span resize grows leaf tracks only — nested padding stays fixed", () => {
    const layout = AdjustableLayout.from({
      grid: { contentCols: 4, contentRows: 4 },
      sizing: sized(
        [12, 55, 12, 72],
        [12, 61, 61, 12],
        [
          {
            id: "a",
            size: { w: 35, h: 41 },
            margin: { top: 10, right: 10, bottom: 10, left: 10 },
          },
          {
            id: "b",
            size: { w: 35, h: 41 },
            margin: { top: 10, right: 10, bottom: 10, left: 10 },
          },
          {
            id: "side",
            margin: { top: 10, right: 10, bottom: 10, left: 10 },
          },
        ],
      ),
      placements: [
        { id: "a", col: 2, row: 2 },
        { id: "b", col: 2, row: 3 },
        { id: "stack", col: 1, row: 1, colEnd: 3, rowEnd: 4 },
        { id: "side", col: 4, row: 1, rowEnd: 4 },
      ],
      contradictions: {},
    });

    expect(layout.resizeElement("a", { w: 55, h: 61 })).toBe(true);
    expect(layout.sizing.grid.contentColSizes).toEqual([12, 75, 12, 72]);
    expect(layout.sizing.grid.contentRowSizes[0]).toBe(12);
    expect(layout.sizing.grid.contentRowSizes[1]).toBe(81);
  });

  it("setMargin / clearMargin update occupancy tracks", () => {
    const layout = AdjustableLayout.from({
      grid: { contentCols: 4, contentRows: 4 },
      sizing: sized(
        [12, 55, 12, 72],
        [12, 61, 61, 12],
        [{ id: "a", size: { w: 35, h: 41 } }],
      ),
      placements: [
        { id: "a", col: 2, row: 2 },
        { id: "stack", col: 1, row: 1, colEnd: 3, rowEnd: 4 },
      ],
      contradictions: {},
    });

    expect(
      layout.setMargin("a", { top: 10, right: 10, bottom: 10, left: 10 }),
    ).toBe(true);
    expect(element(layout, "a")?.margin).toEqual({
      top: 10,
      right: 10,
      bottom: 10,
      left: 10,
    });
    expect(layout.clearMargin("a")).toBe(true);
    expect(element(layout, "a")?.margin).toBeUndefined();
  });

  it("lifts track sizes off a pre-split snapshot", () => {
    const layout = AdjustableLayout.from({
      grid: {
        contentCols: 1,
        contentRows: 1,
        gutter: 0,
        minCol: 40,
        minRow: 40,
        contentColSizes: [160],
        contentRowSizes: [120],
        colSizes: [160],
        rowSizes: [120],
        minWidth: 480,
        minHeight: 120,
      },
      placements: [
        {
          id: "a",
          col: 1,
          row: 1,
          size: { w: 60, h: 40 },
          margin: { top: 10, right: 10, bottom: 10, left: 10 },
        },
      ],
    } as unknown as LayoutData);
    expect(layout.grid).toEqual({ contentCols: 1, contentRows: 1 });
    expect(layout.sizing.grid.colSizes).toEqual([160]);
    expect(layout.sizing.grid.minWidth).toBe(480);
    expect(element(layout, "a")).toMatchObject({
      size: { w: 60, h: 40 },
      margin: { top: 10, right: 10, bottom: 10, left: 10 },
    });
    expect(layout.placements.a).toEqual({ id: "a", col: 1, row: 1 });
  });

  it("toJSON round-trips placements as an array", () => {
    const source = sampleLayout();
    const layout = AdjustableLayout.from(source);
    layout.resizeElement("a", { w: 110, h: 60 });
    const json = layout.toJSON();
    expect(Array.isArray(json.placements)).toBe(true);
    expect(json.sizing?.elements.find((e) => e.id === "a")).toMatchObject({
      size: { w: 110, h: 60 },
    });
    expect(source.sizing?.elements.find((e) => e.id === "a")).toMatchObject({
      size: { w: 100, h: 60 },
    });
  });
});
