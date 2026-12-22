/** Insert used routing lanes into the grid and remap placements / routes. */

import {
  Direction,
  type BoxInsets,
  type GridSize,
  type GridVertex,
  type LayoutData,
  type LayoutPlacement,
  type PortOrHubLayoutPlacement,
  type RectangularConnectedLayoutPlacement,
  type RouteLayout,
} from "@kite9/model";
import type { RouteStep } from "./routing/ssp.js";
import type { HubTerminal, Track, TrackGraph } from "./track-graph.js";

/**
 * Minimum inserted routing-lane width (px). Track is drawn / painted at the
 * lane centre, so clearance from each neighbouring content-cell edge is ~half
 * of this.
 */
export const DEFAULT_LANE_PX = 40;

function isRect(
  p: LayoutPlacement,
): p is RectangularConnectedLayoutPlacement {
  return "col" in p && "row" in p;
}

export type RoutedConnection = {
  id: string;
  start: HubTerminal;
  end: HubTerminal;
  steps: RouteStep[];
  /** Required lane clearance in px (from connection margin / gutter). */
  lanePx: number;
};

/**
 * Maps pre-inflate seam `after` into the inflated grid.
 * - `*Edge`: grid-edge / track index for {@link GridVertex} (left of the
 *   single inserted lane when used — paint uses that track’s **centre**)
 * - `*Px`: pixel position for debug draw (lane **centre** when used, else edge)
 */
export type SeamRemap = {
  vEdge: Map<number, number>;
  hEdge: Map<number, number>;
  vPx: Map<number, number>;
  hPx: Map<number, number>;
};

/**
 * Bump rectangular placements after inserting `count` tracks at `after`.
 * Spanning rects (`colEnd`/`rowEnd`) grow once when the insert sits inside
 * or before their end — do not also re-apply a contained-span bump.
 */
function bumpPlacementsAfterInsert(
  placements: LayoutPlacement[],
  axis: "col" | "row",
  after: number,
  count: number,
): void {
  for (const p of placements) {
    if (!isRect(p)) continue;
    if (axis === "col") {
      if (p.col > after) p.col += count;
      if (p.colEnd != null && p.colEnd > after) p.colEnd += count;
    } else {
      if (p.row > after) p.row += count;
      if (p.rowEnd != null && p.rowEnd > after) p.rowEnd += count;
    }
  }
}

export type InflateResult = {
  layout: LayoutData;
  remap: SeamRemap;
};

function edgeCoords(sizes: readonly number[]): number[] {
  const out = [0];
  let sum = 0;
  for (const s of sizes) {
    sum += s;
    out.push(sum);
  }
  return out;
}

/**
 * Inflated content-track index for a stub corridor.
 * Stubs do not insert lanes; paint uses the owner placement’s **edge cell** on
 * {@link HubTerminal.edge} for the perimeter sides, and the hub’s along% cell
 * for the spanning edge — so multi-cell bodies get one mid-cell corridor per hub.
 */
export function stubContentTrackIndex(
  stub: Track,
  graph: TrackGraph,
  inflatedLayout: LayoutData,
): number | undefined {
  const hub = graph.hubs.find((h) => h.stub === stub);
  if (!hub) return undefined;
  const p = inflatedLayout.placements.find((pl) => pl.id === hub.onId);
  if (!p || !isRect(p)) return undefined;
  const c0 = p.col - 1;
  const c1 = (p.colEnd ?? p.col) - 1;
  const r0 = p.row - 1;
  const r1 = (p.rowEnd ?? p.row) - 1;
  if (stub.axis === "v") {
    // UP/DOWN hubs: column under this hub's along% (one mid-cell hub per col).
    // LEFT/RIGHT would emit column at that side if ever paired with a V stub.
    switch (hub.edge) {
      case Direction.LEFT:
        return c0;
      case Direction.RIGHT:
        return c1;
      default: {
        const frac = c0 + (hub.along / 100) * (c1 - c0 + 1);
        return Math.min(c1, Math.max(c0, Math.floor(frac)));
      }
    }
  }
  switch (hub.edge) {
    case Direction.UP:
      return r0;
    case Direction.DOWN:
      return r1;
    default: {
      // LEFT/RIGHT hubs: row under this hub's along%.
      const frac = r0 + (hub.along / 100) * (r1 - r0 + 1);
      return Math.min(r1, Math.max(r0, Math.floor(frac)));
    }
  }
}

/** Compaction-PNG style id for a track (`v3`, `h2s:one.u`, `v1i`). */
export function trackDebugLabel(t: Track, graph: TrackGraph): string {
  if (t.kind === "stub") {
    const hub = graph.hubs.find((h) => h.stub === t);
    const base = `${t.axis}${t.after}s`;
    return hub ? `${base}:${hub.onId}.${hub.edge[0]}` : base;
  }
  if (t.kind === "terminal") {
    const hub = graph.hubs.find(
      (h) => h.terminalIntersection.h === t || h.terminalIntersection.v === t,
    );
    return hub ? `${t.axis}t:${hub.onId}.${hub.edge[0]}` : `${t.axis}t`;
  }
  if (t.kind === "inner") return `${t.axis}${t.after}i`;
  return `${t.axis}${t.after}`;
}

/** Stub track id is `${onId}__hub__${edge}__stub`. */
function stubOwnerId(stub: Track): string | undefined {
  const m = /^(.+)__hub__(?:left|right|up|down)__stub$/.exec(stub.id);
  return m?.[1];
}

/**
 * Emit index for one axis of an intersection (undefined for terminal partner).
 * Foreign stubs (owner ∉ connection ends) are omitted so colocated hops onto
 * another element’s stub cannot paint through that body.
 */
function axisEmitIndex(
  track: Track,
  graph: TrackGraph,
  layout: LayoutData,
  remapEdge: Map<number, number>,
  allowedStubOwners?: Set<string>,
): number | undefined {
  if (track.kind === "terminal") return undefined;
  if (track.kind === "stub") {
    const owner = stubOwnerId(track);
    if (
      allowedStubOwners != null &&
      owner != null &&
      !allowedStubOwners.has(owner)
    ) {
      return undefined;
    }
    return stubContentTrackIndex(track, graph, layout);
  }
  return remapEdge.get(track.after) ?? track.after;
}

/**
 * Insert used routing lanes into the grid (≥10px or route margin), renumber
 * placements, append hubs, write GridVertex routes.
 *
 * Each used seam inserts **one** column/row (the track channel). Paint treats
 * `{xi}`/`{yi}` as that track’s centre line. Stubs keep `after` ids but do not
 * insert lanes (mid-cell corridors, not boundary splices).
 */
export function inflateLayout(
  graph: TrackGraph,
  routed: RoutedConnection[],
): InflateResult {
  const layout: LayoutData = JSON.parse(
    JSON.stringify(graph.layout),
  ) as LayoutData;
  const grid = layout.sizing?.grid;
  if (!grid) throw new Error("inflateLayout requires LayoutData.sizing");

  const usedV = new Map<number, number>(); // after → lane px
  const usedH = new Map<number, number>();

  for (const t of graph.tracks) {
    if (t.usedBy.size === 0) continue;
    // Stubs/terminals run through existing cells — do not splice lanes.
    if (t.kind === "stub" || t.kind === "terminal" || t.after < 0) continue;
    let need = DEFAULT_LANE_PX;
    for (const cid of t.usedBy) {
      const r = routed.find((x) => x.id === cid);
      if (r) need = Math.max(need, r.lanePx);
    }
    // Clear adjacent placement margins so the lane centre sits outside the
    // content box, not flush with a margin-inflated cell edge.
    need = Math.max(need, clearanceForSeam(graph, t.axis, t.after));
    if (t.axis === "v") {
      usedV.set(t.after, Math.max(usedV.get(t.after) ?? 0, need));
    } else {
      usedH.set(t.after, Math.max(usedH.get(t.after) ?? 0, need));
    }
  }

  // Insert high→low so earlier indices stay stable while splicing.
  const vInserts = [...usedV.entries()].sort((a, b) => b[0] - a[0]);
  for (const [after, px] of vInserts) {
    grid.colSizes.splice(after, 0, px);
    grid.contentColSizes.splice(after, 0, px);
    layout.grid.contentCols += 1;
    bumpPlacementsAfterInsert(layout.placements, "col", after, 1);
  }

  const hInserts = [...usedH.entries()].sort((a, b) => b[0] - a[0]);
  for (const [after, px] of hInserts) {
    grid.rowSizes.splice(after, 0, px);
    grid.contentRowSizes.splice(after, 0, px);
    layout.grid.contentRows += 1;
    bumpPlacementsAfterInsert(layout.placements, "row", after, 1);
  }

  const remap = buildSeamRemap(
    graph.layout.grid.contentCols,
    graph.layout.grid.contentRows,
    usedV,
    usedH,
    grid,
  );

  // All hubs (used or not) so compaction can draw every spur + hub dot.
  const allHubs = new Map<string, PortOrHubLayoutPlacement>();
  for (const hub of graph.hubs) {
    allHubs.set(hub.id, {
      id: hub.id,
      onId: hub.onId,
      edge: hub.edge,
      along: hub.along,
      type: hub.type,
    });
  }
  const routes: Record<string, RouteLayout> = {};

  for (const r of routed) {
    for (const hub of [r.start, r.end]) {
      allHubs.set(hub.id, {
        id: hub.id,
        onId: hub.onId,
        edge: hub.edge,
        along: hub.along,
        type: hub.type,
      });
    }

    // Emit single-axis track targets: push {xi} / {yi} when that axis changes.
    // Stub → owner edge cell (incident ends only); terminal → omit; seam → remap.
    // Optional `track` matches compaction PNG labels (debug only).
    // Skip glyph-side terminal intersections: the hub anchor is already the seed
    // / goal. Emitting the stub’s along-axis there would paint *parallel* to the
    // edge (e.g. vertical run down a RIGHT hub) before leaving on the stub.
    const allowedStubOwners = new Set([r.start.onId, r.end.onId]);
    const vertices: GridVertex[] = [];
    let prevXi: number | undefined;
    let prevYi: number | undefined;
    for (const step of r.steps) {
      const ix = step.intersection;
      if (
        ix === r.start.terminalIntersection ||
        ix === r.end.terminalIntersection
      ) {
        continue;
      }
      const xi = axisEmitIndex(
        ix.v,
        graph,
        layout,
        remap.vEdge,
        allowedStubOwners,
      );
      const yi = axisEmitIndex(
        ix.h,
        graph,
        layout,
        remap.hEdge,
        allowedStubOwners,
      );
      const vLabel = trackDebugLabel(ix.v, graph);
      const hLabel = trackDebugLabel(ix.h, graph);

      if (prevXi === undefined && prevYi === undefined) {
        // First junction: facing axis first (leave along stub), then stub cell.
        if (xi != null) {
          vertices.push({ xi, track: vLabel });
          prevXi = xi;
        }
        if (yi != null) {
          vertices.push({ yi, track: hLabel });
          prevYi = yi;
        }
      } else {
        if (xi != null && xi !== prevXi) {
          vertices.push({ xi, track: vLabel });
          prevXi = xi;
        }
        if (yi != null && yi !== prevYi) {
          vertices.push({ yi, track: hLabel });
          prevYi = yi;
        }
      }
    }
    routes[r.id] = {
      startId: r.start.id,
      endId: r.end.id,
      route: vertices,
    };
  }

  layout.placements.push(...allHubs.values());
  layout.routes = routes;
  return { layout, remap };
}

/** Min lane width from facing margins of rects on either side of a seam. */
function clearanceForSeam(
  graph: TrackGraph,
  axis: "h" | "v",
  after: number,
): number {
  let facing = 0;
  for (const r of graph.rects.values()) {
    const c0 = r.col;
    const c1 = r.colEnd ?? r.col;
    const r0 = r.row;
    const r1 = r.rowEnd ?? r.row;
    const m: BoxInsets | undefined = graph.layout.sizing?.elements.find(
      (e) => e.id === r.id,
    )?.margin;
    if (axis === "v") {
      if (c1 === after) facing = Math.max(facing, m?.right ?? 0);
      if (c0 - 1 === after) facing = Math.max(facing, m?.left ?? 0);
    } else {
      if (r1 === after) facing = Math.max(facing, m?.bottom ?? 0);
      if (r0 - 1 === after) facing = Math.max(facing, m?.top ?? 0);
    }
  }
  // Both sides contribute: track centre needs facing clearance each way.
  return Math.max(DEFAULT_LANE_PX, facing * 2);
}

/**
 * Pre-inflate seam `after` → inflated edge/track index + draw pixel.
 * Used seams: one lane; edge = left of lane; pixel = lane centre.
 * Unused seams: edge = content boundary; pixel nudged **outward** by
 * half {@link DEFAULT_LANE_PX} so unused debug tracks stay off glyph borders.
 */
function buildSeamRemap(
  originalCols: number,
  originalRows: number,
  usedV: Map<number, number>,
  usedH: Map<number, number>,
  inflated: GridSize,
): SeamRemap {
  const vSorted = [...usedV.keys()].sort((a, b) => a - b);
  const hSorted = [...usedH.keys()].sort((a, b) => a - b);
  const xs = edgeCoords(inflated.colSizes);
  const ys = edgeCoords(inflated.rowSizes);
  const clear = DEFAULT_LANE_PX / 2;

  const vEdge = new Map<number, number>();
  const vPx = new Map<number, number>();
  for (let after = 0; after <= originalCols; after++) {
    const before = vSorted.filter((a) => a < after).length;
    const leftEdge = after + before;
    vEdge.set(after, leftEdge);
    if (usedV.has(after)) {
      const left = xs[leftEdge] ?? 0;
      const size = inflated.colSizes[leftEdge] ?? 0;
      vPx.set(after, left + size / 2);
    } else {
      const edgePx =
        xs[Math.max(0, Math.min(leftEdge, xs.length - 1))] ?? 0;
      // Only push true outer seams outside the diagram; internal unused
      // seams stay on the grid edge (padding / cell boundaries).
      const outward =
        after === 0 ? -clear : after === originalCols ? clear : 0;
      vPx.set(after, edgePx + outward);
    }
  }

  const hEdge = new Map<number, number>();
  const hPx = new Map<number, number>();
  for (let after = 0; after <= originalRows; after++) {
    const before = hSorted.filter((a) => a < after).length;
    const topEdge = after + before;
    hEdge.set(after, topEdge);
    if (usedH.has(after)) {
      const top = ys[topEdge] ?? 0;
      const size = inflated.rowSizes[topEdge] ?? 0;
      hPx.set(after, top + size / 2);
    } else {
      const edgePx =
        ys[Math.max(0, Math.min(topEdge, ys.length - 1))] ?? 0;
      const outward =
        after === 0 ? -clear : after === originalRows ? clear : 0;
      hPx.set(after, edgePx + outward);
    }
  }

  return { vEdge, hEdge, vPx, hPx };
}
