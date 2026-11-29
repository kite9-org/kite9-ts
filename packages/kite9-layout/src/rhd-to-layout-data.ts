/**
 * RHD placement → {@link LayoutData}: quantize unit-square leaf bounds
 * into content grid cells. Pixel sizes are filled later by templating.
 */

import type { Diagram, DiagramElement, LayoutData, LayoutPlacement } from "@kite9/model";
import { isConnected, isConnectedRectangular, isRectangular } from "./common/elements/TypeGuards.js";
import type { LayoutResult } from "./layout.js";
import { LogicException } from "./logging/LogicException.js";
import { Tools } from "./planarization/Tools.js";
import {
  isCompoundGroup,
  isLeafGroup,
  type Group,
} from "./planarization/rhd/grouping/basic/group/Group.js";
import type { LeafGroup } from "./planarization/rhd/grouping/basic/group/LeafGroup.js";
import { ConnectedGroupLinkNode } from "./planarization/rhd/grouping/ConnectedGroupLinkNode.js";
import { PositionRoutingInfo } from "./planarization/rhd/position/PositionRoutingInfo.js";
import type { PositionRoutableHandler2D } from "./planarization/rhd/position/PositionRoutableHandler2D.js";

type LeafBox = {
  id: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
};

function collectLeaves(g: Group, out: LeafGroup[]): void {
  if (isLeafGroup(g)) {
    out.push(g);
    return;
  }
  if (isCompoundGroup(g)) {
    collectLeaves(g.a, out);
    collectLeaves(g.b, out);
  }
}

function uniqueSorted(vals: number[]): number[] {
  const eps = 1e-9;
  const sorted = [...vals].sort((a, b) => a - b);
  const out: number[] = [];
  for (const v of sorted) {
    if (out.length === 0 || Math.abs(out[out.length - 1]! - v) > eps) {
      out.push(v);
    }
  }
  return out;
}

/** 1-based content index of the cell whose left/top edge is `edge` in `breaks`. */
function edgeIndex(breaks: number[], edge: number): number {
  const eps = 1e-9;
  for (let i = 0; i < breaks.length; i++) {
    if (Math.abs(breaks[i]! - edge) <= eps) return i + 1;
  }
  throw new LogicException(`Breakpoint ${edge} not found in ${breaks.join(",")}`);
}

function collectContradictions(
  diagram: Diagram,
): LayoutData["contradictions"] {
  const out: LayoutData["contradictions"] = {};
  const seen = new Set<string>();
  const walk = (de: DiagramElement): void => {
    if (isConnected(de)) {
      for (const link of de.getLinks()) {
        const id = link.getID();
        if (seen.has(id)) continue;
        seen.add(id);
        if (!Tools.isConnectionContradicting(link)) continue;
        out[id] = { rendered: Tools.isConnectionRendered(link) };
      }
    }
    if (isRectangular(de)) {
      for (const child of de.getContents()) walk(child);
    }
  };
  walk(diagram);
  return out;
}

function emptyGrid(diagram: Diagram): LayoutData {
  return {
    grid: { contentCols: 1, contentRows: 1 },
    placements: [],
    contradictions: collectContradictions(diagram),
  };
}

/**
 * Convert an RHD {@link LayoutResult} into a position-only {@link LayoutData}.
 *
 * Leaf groups for glyphs are usually temporary hubs (`ConnectedGroupLinkNode`);
 * the paint element is {@link LeafGroup.container}. Multiple leaves that share
 * a container (directed hubs) have their unit-square bounds unioned.
 */
export function rhdToLayoutData(
  result: LayoutResult,
  diagram: Diagram,
): LayoutData {
  const groups = [...result.grouping.groups()];
  if (groups.length !== 1) {
    throw new LogicException(
      `rhdToLayoutData: expected one top group, got ${groups.length}`,
    );
  }
  const top = groups[0]!;
  const leaves: LeafGroup[] = [];
  collectLeaves(top, leaves);

  const byId = new Map<string, LeafBox>();
  const seams: { minX: number; maxX: number; minY: number; maxY: number }[] = [];
  const rh: PositionRoutableHandler2D = result.routable;

  for (const leaf of leaves) {
    const pri = rh.getPlacedPosition(leaf);
    if (!(pri instanceof PositionRoutingInfo)) {
      throw new LogicException(
        `rhdToLayoutData: no PositionRoutingInfo for leaf ${leaf.groupNumber}`,
      );
    }
    const bounds = {
      minX: pri.getMinX(),
      maxX: pri.getMaxX(),
      minY: pri.getMinY(),
      maxY: pri.getMaxY(),
    };
    if (leaf.connected instanceof ConnectedGroupLinkNode && leaf.connected.placeholder) {
      seams.push(bounds);
      continue;
    }

    const container = leaf.container;
    if (!isConnectedRectangular(container)) continue;

    const id = container.getID();
    const existing = byId.get(id);
    if (existing) {
      existing.minX = Math.min(existing.minX, pri.getMinX());
      existing.maxX = Math.max(existing.maxX, pri.getMaxX());
      existing.minY = Math.min(existing.minY, pri.getMinY());
      existing.maxY = Math.max(existing.maxY, pri.getMaxY());
      continue;
    }

    byId.set(id, { id, ...bounds });
  }

  const boxes = [...byId.values()];
  if (boxes.length === 0) {
    return emptyGrid(diagram);
  }

  const edges = [...boxes, ...seams];
  const xBreaks = uniqueSorted(edges.flatMap((b) => [b.minX, b.maxX]));
  const yBreaks = uniqueSorted(edges.flatMap((b) => [b.minY, b.maxY]));
  const contentCols = Math.max(1, xBreaks.length - 1);
  const contentRows = Math.max(1, yBreaks.length - 1);

  const placements: LayoutPlacement[] = [];

  for (const box of boxes) {
    const col = edgeIndex(xBreaks, box.minX);
    const colEnd = edgeIndex(xBreaks, box.maxX) - 1;
    const row = edgeIndex(yBreaks, box.minY);
    const rowEnd = edgeIndex(yBreaks, box.maxY) - 1;

    placements.push({
      id: box.id,
      col,
      row,
      ...(colEnd > col ? { colEnd } : {}),
      ...(rowEnd > row ? { rowEnd } : {}),
    });
  }

  placements.sort((a, b) => a.id.localeCompare(b.id));

  return {
    grid: { contentCols, contentRows },
    placements,
    contradictions: collectContradictions(diagram),
  };
}
