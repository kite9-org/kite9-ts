/** Dijkstra successive-shortest-path over track intersections. */

import {
  isHorizontalDirection,
  type Direction,
} from "@kite9/model";
import type { HubTerminal, Intersection, Track } from "../track-graph.js";

export type RouteStep = {
  intersection: Intersection;
  /** Track travelled along to arrive here (null for start). */
  along: Track | null;
};

type Path = {
  steps: RouteStep[];
  cost: number;
  /** Last travel direction for turn costing. */
  lastAlong: Track | null;
};

const TURN_COST = 10;
const STEP_COST = 1;

/** Stub track id is `${onId}__hub__${edge}__stub` from {@link hubId}. */
function stubOwnerId(stub: Track): string | undefined {
  const m = /^(.+)__hub__(?:left|right|up|down)__stub$/.exec(stub.id);
  return m?.[1];
}

function neighbours(
  at: Intersection,
  along: Track | null,
  allowedStubOwners: Set<string>,
): { next: Intersection; via: Track }[] {
  const out: { next: Intersection; via: Track }[] = [];
  const push = (next: Intersection, via: Track) => {
    // Perimeter permeability: do not travel *along* a rectangular’s stub
    // unless the connection is incident to that owner.
    if (via.kind === "stub") {
      const owner = stubOwnerId(via);
      if (owner != null && !allowedStubOwners.has(owner)) return;
    }
    out.push({ next, via });
  };
  for (const n of at.alongH) {
    push(n, at.h);
  }
  for (const n of at.alongV) {
    push(n, at.v);
  }
  void along;
  return out;
}

/**
 * Shortest path from any start hub **terminal** (glyph-edge) intersection to
 * any end hub terminal. Seeds/goals are {@link HubTerminal.terminalIntersection};
 * the facing T-junction is a normal graph neighbour along the stub.
 *
 * Travelling on a stub is allowed only when the stub’s owner is a start or end
 * rectangular (permeability check at that element’s perimeter).
 */
export function shortestPath(
  starts: HubTerminal[],
  ends: HubTerminal[],
): { steps: RouteStep[]; start: HubTerminal; end: HubTerminal } | null {
  if (starts.length === 0 || ends.length === 0) return null;

  const endSet = new Map(
    ends.map((e) => [e.terminalIntersection.id, e]),
  );

  const allowedStubOwners = new Set<string>();
  for (const s of starts) allowedStubOwners.add(s.onId);
  for (const e of ends) allowedStubOwners.add(e.onId);

  type Node = {
    ix: Intersection;
    cost: number;
    prev: Node | null;
    via: Track | null;
    start: HubTerminal;
  };

  const best = new Map<string, number>();
  const queue: Node[] = [];

  for (const s of starts) {
    const n: Node = {
      ix: s.terminalIntersection,
      cost: 0,
      prev: null,
      via: null,
      start: s,
    };
    queue.push(n);
    best.set(`${s.id}|${s.terminalIntersection.id}`, 0);
  }

  let found: Node | null = null;

  while (queue.length > 0) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift()!;
    const endHub = endSet.get(cur.ix.id);
    if (endHub && cur.start.onId !== endHub.onId) {
      found = cur;
      (found as Node & { end?: HubTerminal }).end = endHub;
      break;
    }

    for (const { next, via } of neighbours(
      cur.ix,
      cur.via,
      allowedStubOwners,
    )) {
      const turn = cur.via != null && cur.via !== via ? TURN_COST : 0;
      const nextCost = cur.cost + STEP_COST + turn;
      const key = `${cur.start.id}|${next.id}`;
      const prevBest = best.get(key);
      if (prevBest != null && prevBest <= nextCost) continue;
      best.set(key, nextCost);
      queue.push({
        ix: next,
        cost: nextCost,
        prev: cur,
        via,
        start: cur.start,
      });
    }
  }

  if (!found) return null;
  const endHub =
    (found as Node & { end?: HubTerminal }).end ?? endSet.get(found.ix.id)!;
  const steps: RouteStep[] = [];
  let n: Node | null = found;
  while (n) {
    steps.push({ intersection: n.ix, along: n.via });
    n = n.prev;
  }
  steps.reverse();
  return { steps, start: found.start, end: endHub };
}

/**
 * Facing track at a hub: left/right sit on the vertical seam; up/down on the
 * horizontal. Do not mark the unused cross-axis (e.g. top h-seam for a
 * left↔right hop).
 */
function facingTrack(hub: HubTerminal, ix: Intersection): Track {
  return isHorizontalDirection(hub.edge) ? ix.v : ix.h;
}

/** First path step that is not the glyph-side terminal (usually the facing junction). */
function firstNonTerminalStep(
  steps: RouteStep[],
  hub: HubTerminal,
): RouteStep | undefined {
  return steps.find((s) => s.intersection !== hub.terminalIntersection);
}

/** Last path step that is not the glyph-side terminal. */
function lastNonTerminalStep(
  steps: RouteStep[],
  hub: HubTerminal,
): RouteStep | undefined {
  for (let i = steps.length - 1; i >= 0; i--) {
    const s = steps[i]!;
    if (s.intersection !== hub.terminalIntersection) return s;
  }
  return undefined;
}

/** Mark tracks used by a routed path (travelled + stubs + facing seams). */
export function markTracksUsed(
  steps: RouteStep[],
  connectionId: string,
  start: HubTerminal,
  end: HubTerminal,
): void {
  for (const s of steps) {
    if (s.along) s.along.usedBy.add(connectionId);
  }
  start.stub.usedBy.add(connectionId);
  end.stub.usedBy.add(connectionId);
  if (steps.length === 0) return;
  const startFace = firstNonTerminalStep(steps, start);
  const endFace = lastNonTerminalStep(steps, end);
  if (startFace) {
    facingTrack(start, startFace.intersection).usedBy.add(connectionId);
  }
  if (endFace) {
    facingTrack(end, endFace.intersection).usedBy.add(connectionId);
  }
}

export type { Direction, Path };
