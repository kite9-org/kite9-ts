/** Place connections onto a track graph and return inflated LayoutData. */

import {
  DiagramElementType,
  Dimension,
  Direction,
  reverseDirection,
  type Connected,
  type Connection,
  type Diagram,
  type DiagramElement,
  type LayoutData,
  type Port,
} from "@kite9/model";
import {
  inflateLayout,
  DEFAULT_LANE_PX,
  type RoutedConnection,
  type SeamRemap,
} from "./inflate.js";
import {
  markTracksUsed,
  shortestPath,
  type RouteStep,
} from "./routing/ssp.js";
import {
  buildTrackGraph,
  createHub,
  hubsOnRectangular,
  wireIntersectionNeighbours,
  type HubTerminal,
  type TrackGraph,
} from "./track-graph.js";

function isConnection(de: DiagramElement): de is Connection {
  return de.getType() === DiagramElementType.CONNECTION;
}

function isPort(de: DiagramElement): de is Port {
  return de.getType() === DiagramElementType.PORT;
}

function collectConnections(diagram: Diagram): Connection[] {
  const out: Connection[] = [];
  const walk = (el: DiagramElement) => {
    if (isConnection(el)) out.push(el);
    const contents = (el as { getContents?: () => readonly DiagramElement[] })
      .getContents?.();
    if (contents) for (const c of contents) walk(c);
  };
  walk(diagram);
  return out;
}

function portAlongPercent(port: Port): number {
  // PortAdapter encodes `along` via getContainerPosition (PERCENTAGE amount).
  const p = port.getContainerPosition(Dimension.H);
  return Number.isFinite(p.amount) ? p.amount : 50;
}

function terminalsForConnected(
  graph: TrackGraph,
  c: Connected,
): HubTerminal[] {
  if (isPort(c)) {
    const parent = c.getParent();
    const rect = graph.rects.get(parent.getID());
    if (!rect) return [];
    const edge = c.getPortDirection();
    const along = portAlongPercent(c);
    // Prefer the mid-edge hub nearest along≈50; otherwise build a dedicated port hub.
    if (Math.abs(along - 50) < 0.5) {
      const existing = hubsOnRectangular(graph, rect).filter(
        (h) => h.edge === edge,
      );
      if (existing.length > 0) {
        const nearest = existing.reduce((best, h) =>
          Math.abs(h.along - along) < Math.abs(best.along - along) ? h : best,
        );
        return [{ ...nearest, id: c.getID() }];
      }
    }
    const hub = createHub(graph, rect, edge, along, c.getID());
    if (!hub) return [];
    graph.hubs.push(hub);
    wireIntersectionNeighbours(graph.intersections);
    return [hub];
  }
  const rect = graph.rects.get(c.getID());
  if (!rect) return [];
  return hubsOnRectangular(graph, rect);
}

/** Hubs facing `edge` on a connected; empty if none. */
function terminalsOnEdge(
  graph: TrackGraph,
  c: Connected,
  edge: Direction,
): HubTerminal[] {
  return terminalsForConnected(graph, c).filter((h) => h.edge === edge);
}

function lanePxFor(connection: Connection): number {
  let need = DEFAULT_LANE_PX;
  for (const d of [
    Direction.UP,
    Direction.DOWN,
    Direction.LEFT,
    Direction.RIGHT,
  ]) {
    need = Math.max(need, connection.getMargin(d) || 0);
    need = Math.max(need, connection.getPadding(d) || 0);
  }
  const from = connection.getFrom();
  const to = connection.getTo();
  const gutters = [from, to].map((e) => {
    const g = e as unknown as { getLinkGutter?: () => number };
    return typeof g.getLinkGutter === "function" ? g.getLinkGutter() : 0;
  });
  need = Math.max(need, ...gutters, DEFAULT_LANE_PX);
  return need;
}

function flagContradiction(layout: LayoutData, id: string): void {
  layout.contradictions[id] = { rendered: true };
}

/**
 * True when the path changes axis on any travelled track (including own stubs).
 * Any turn is a contradiction for directed links.
 */
export function pathTurns(steps: RouteStep[]): boolean {
  const axes: Array<"h" | "v"> = [];
  for (const s of steps) {
    const along = s.along;
    if (!along) continue;
    if (along.kind === "terminal") continue;
    if (axes.length === 0 || axes[axes.length - 1] !== along.axis) {
      axes.push(along.axis);
    }
  }
  return axes.length > 1;
}

export type RouteConnectionsResult = {
  layout: LayoutData;
  graph: TrackGraph;
  /** Pre-inflate seam → inflated edge / pixel (for debug draw). */
  remap: SeamRemap;
};

/**
 * Route all diagram connections over tracks derived from `layout`, then
 * inflate used lanes into the grid. Deep-clones via inflate; input is not mutated.
 */
export function routeConnections(
  diagram: Diagram,
  layout: LayoutData,
): LayoutData {
  return routeConnectionsWithGraph(diagram, layout).layout;
}

/** Same as {@link routeConnections}, also returns the track graph (for debug PNG). */
export function routeConnectionsWithGraph(
  diagram: Diagram,
  layout: LayoutData,
): RouteConnectionsResult {
  const cloned = JSON.parse(JSON.stringify(layout)) as LayoutData;
  cloned.contradictions = { ...(cloned.contradictions ?? {}) };
  const graph = buildTrackGraph(diagram, cloned);
  const routed: RoutedConnection[] = [];

  for (const conn of collectConnections(diagram)) {
    const id = conn.getID();
    const dir = conn.getDrawDirection();
    const from = conn.getFrom();
    const to = conn.getTo();

    let path: ReturnType<typeof shortestPath> = null;

    if (dir != null) {
      const opposite = reverseDirection(dir)!;
      const directedStarts = terminalsOnEdge(graph, from, dir);
      const directedEnds = terminalsOnEdge(graph, to, opposite);
      if (directedStarts.length > 0 && directedEnds.length > 0) {
        path = shortestPath(directedStarts, directedEnds);
      }
      if (!path) {
        // Side-constrained route failed — mark and fall back to any hubs.
        flagContradiction(cloned, id);
      }
    }

    if (!path) {
      const starts = terminalsForConnected(graph, from);
      const ends = terminalsForConnected(graph, to);
      if (starts.length > 0 && ends.length > 0) {
        path = shortestPath(starts, ends);
      }
    }

    if (!path) {
      flagContradiction(cloned, id);
      continue;
    }

    // Directed links must be straight and leave/enter on the declared sides
    if (dir != null) {
      const opposite = reverseDirection(dir)!;
      const wrongSides =
        path.start.edge !== dir || path.end.edge !== opposite;
      if (wrongSides || pathTurns(path.steps)) {
        flagContradiction(cloned, id);
      }
    }

    markTracksUsed(path.steps, id, path.start, path.end);
    routed.push({
      id,
      start: path.start,
      end: path.end,
      steps: path.steps,
      lanePx: lanePxFor(conn),
    });
  }

  const inflated = inflateLayout(graph, routed);
  // Inflate deep-clones layout; copy contradiction flags onto the result.
  inflated.layout.contradictions = { ...cloned.contradictions };
  return { layout: inflated.layout, graph, remap: inflated.remap };
}
