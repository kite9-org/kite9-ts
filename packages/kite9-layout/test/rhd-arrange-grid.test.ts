import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { layout } from "../src/layout.js";
import type { LayoutData } from "@kite9/model";
import {
  fixedSizer,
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

describe("layout (RHD → naive LayoutData)", () => {
  it("empty diagram", () => {
    const diagram = stubDiagram([]);
    expect(layout(diagram, fixedSizer)).toEqual(loadExpected("empty"));
  });

  it("single connected rectangular", () => {
    const a = stubConnected("a");
    const diagram = stubDiagram([a]);
    expect(layout(diagram, fixedSizer)).toEqual(loadExpected("single"));
  });

  it("two unconnected rectangulars", () => {
    const a = stubConnected("a");
    const b = stubConnected("b");
    const diagram = stubDiagram([a, b]);
    expect(layout(diagram, fixedSizer)).toEqual(
      loadExpected("two-unconnected"),
    );
  });

  it("two connected rectangulars (undirected)", () => {
    const a = stubConnected("a");
    const b = stubConnected("b");
    const link = stubUndirectedConnection("link", a, b);
    const diagram = stubDiagram([a, b], [link]);
    expect(layout(diagram, fixedSizer)).toEqual(
      loadExpected("two-connected"),
    );
  });
});
