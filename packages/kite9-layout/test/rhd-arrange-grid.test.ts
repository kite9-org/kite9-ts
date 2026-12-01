import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { Layout, type LayoutData } from "@kite9/model";
import { layout } from "../src/layout.js";
import {
  stubConnected,
  stubDiagram,
  stubUndirectedConnection,
} from "./helpers/stubs.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const expectedDir = path.join(here, "expected");

function loadExpected(name: string): LayoutData {
  const file = path.join(expectedDir, `${name}.json`);
  return JSON.parse(readFileSync(file, "utf8")) as LayoutData;
}

/** Baselines omit RHD `debug`; strip before equality. */
function withoutDebug(data: LayoutData): LayoutData {
  const { debug: _debug, ...rest } = data;
  return rest;
}

describe("layout (RHD → naive LayoutData)", () => {
  it("empty diagram", () => {
    const diagram = stubDiagram([]);
    const placed = layout(diagram);
    expect(withoutDebug(placed)).toEqual(loadExpected("empty"));
    expect(placed.debug?.unit).toBe("layer");
  });

  it("single connected rectangular", () => {
    const a = stubConnected("a");
    const diagram = stubDiagram([a]);
    expect(withoutDebug(layout(diagram))).toEqual(loadExpected("single"));
  });

  it("two unconnected rectangulars", () => {
    const a = stubConnected("a");
    const b = stubConnected("b");
    const diagram = stubDiagram([a, b]);
    expect(withoutDebug(layout(diagram))).toEqual(
      loadExpected("two-unconnected"),
    );
  });

  it("mixed grid spans place only the real elements", () => {
    const a = stubConnected("a", { x: [0, 1], y: [0, 0] });
    const b = stubConnected("b", { x: [2, 2], y: [0, 1] });
    const c = stubConnected("c", { x: [0, 0], y: [1, 2] });
    const d = stubConnected("d", { x: [1, 1], y: [2, 2] });
    const diagram = stubDiagram([a, b, c, d], [], Layout.GRID);
    const placed = layout(diagram);

    expect(placed.grid).toEqual({ contentCols: 3, contentRows: 3 });
    expect(placed.placements).toEqual([
      { id: "a", col: 1, row: 1, colEnd: 2 },
      { id: "b", col: 3, row: 1, rowEnd: 2 },
      { id: "c", col: 1, row: 2, rowEnd: 3 },
      { id: "d", col: 2, row: 3 },
    ]);
    expect(placed.placements.map((p) => p.id).join(" ")).not.toMatch(/tmp|bareleaf/);
    expect(placed.debug?.leaves.length).toBeGreaterThan(0);
  });

  it("two connected rectangulars (undirected)", () => {
    const a = stubConnected("a");
    const b = stubConnected("b");
    const link = stubUndirectedConnection("link", a, b);
    const diagram = stubDiagram([a, b], [link]);
    expect(withoutDebug(layout(diagram))).toEqual(
      loadExpected("two-connected"),
    );
  });
});
