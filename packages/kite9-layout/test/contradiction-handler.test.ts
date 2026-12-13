/**
 * BasicContradictionHandler owns the contradictions map (not RI).
 */

import { Direction, Layout } from "@kite9/model";
import type { Connection, Connected } from "@kite9/model";
import { beforeAll, describe, expect, it } from "vitest";
import { Kite9LogFactory } from "../src/logging/Kite9Log.js";
import { NullKite9Log } from "../src/logging/NullKite9Log.js";
import { BasicContradictionHandler } from "../src/planarization/rhd/links/BasicContradictionHandler.js";
import { stubConnected, stubUndirectedConnection } from "./helpers/stubs.js";

beforeAll(() => {
  Kite9LogFactory.factory = () => new NullKite9Log();
});

function stubDirectedConnection(
  id: string,
  from: ReturnType<typeof stubConnected>,
  to: ReturnType<typeof stubConnected>,
  drawDirection: Direction,
): Connection {
  const base = stubUndirectedConnection(id, from, to);
  return {
    ...base,
    getDrawDirection: () => drawDirection,
    getDrawDirectionFrom: (end: Connected) =>
      end === from ? drawDirection : null,
  };
}

describe("BasicContradictionHandler map", () => {
  it("records directed contradictions on the handler map", () => {
    const a = stubConnected("a");
    const b = stubConnected("b");
    const link = stubDirectedConnection("l1", a, b, Direction.RIGHT);
    const ch = new BasicContradictionHandler();

    ch.setContradiction(link, false);

    expect(ch.isContradicting(link)).toBe(true);
    expect(ch.getContradictions()).toEqual({
      l1: { rendered: true },
    });
  });

  it("ignores undirected connections for the map", () => {
    const a = stubConnected("a");
    const b = stubConnected("b");
    const link = stubUndirectedConnection("u1", a, b);
    const ch = new BasicContradictionHandler();

    ch.setContradiction(link, false);

    expect(ch.isContradicting(link)).toBe(false);
    expect(ch.getContradictions()).toEqual({});
  });

  it("flags horizontal links inside a VERTICAL container", () => {
    const parent = stubConnected("box", { layout: Layout.VERTICAL });
    const a = stubConnected("a");
    const b = stubConnected("b");
    a._container = parent;
    b._container = parent;

    const link = stubDirectedConnection("l1", a, b, Direction.RIGHT);
    const ch = new BasicContradictionHandler();
    ch.checkForContainerContradiction(link);

    expect(ch.isContradicting(link)).toBe(true);
    expect(ch.getContradictions().l1).toEqual({ rendered: true });
  });

  it("stores rendered:false when dontRender is true", () => {
    const a = stubConnected("a");
    const b = stubConnected("b");
    const link = stubDirectedConnection("l1", a, b, Direction.DOWN);
    const ch = new BasicContradictionHandler();

    ch.setContradiction(link, true);

    expect(ch.getContradictions()).toEqual({
      l1: { rendered: false },
    });
  });
});
