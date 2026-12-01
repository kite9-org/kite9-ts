/**
 * RHD placement → {@link LayoutData}: quantize unit-square leaf bounds
 * into content grid cells. Pixel sizes are filled later by templating.
 */

import type { LayoutData, LayoutPlacement } from "@kite9/model";
import { isConnectedRectangular } from "./common/elements/TypeGuards.js";
import type { LayoutResult } from "./layout.js";
import { LogicException } from "./logging/LogicException.js";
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
  /**
   * True when a single connection-hub leaf (`-und` / `-dl*`) owned a large RHD
   * slot — paint as 1×1 at the slot centre; keep full bounds as grid breaks.
   * Cleared when multiple leaves union (directed hubs) or for `-bareleaf` /
   * grid occupies.
   */
  shrinkToCell: boolean;
};

/** Connection hubs (not bareleaf / placeholders) may shrink to one paint cell. */
function isShrinkableHubLeaf(leaf: LeafGroup): boolean {
  if (!(leaf.connected instanceof ConnectedGroupLinkNode)) return false;
  if (leaf.connected.placeholder) return false;
  return !leaf.connected.getID().endsWith("-bareleaf");
}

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

function emptyGrid(contradictions: LayoutData["contradictions"]): LayoutData {
  return {
    grid: { contentCols: 1, contentRows: 1 },
    placements: [],
    contradictions: { ...contradictions },
  };
}

/**
 * Convert an RHD {@link LayoutResult} into a position-only {@link LayoutData}.
 *
 * Leaf groups for glyphs are usually temporary hubs (`ConnectedGroupLinkNode`);
 * the paint element is {@link LeafGroup.container}. Multiple leaves that share
 * a container (directed hubs) have their unit-square bounds unioned.
 *
 * A single undirected/directed hub leaf often owns a large binary RHD slot —
 * that slot still contributes grid breaks, but the paint placement is the
 * centre 1×1 cell so stretching the glyph cannot fill planarization space.
 */
export function rhdToLayoutData(result: LayoutResult): LayoutData {
  const contradictions = { ...result.contradictions.getContradictions() };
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
      // Directed multi-hub union — keep full span.
      existing.shrinkToCell = false;
      continue;
    }

    byId.set(id, {
      id,
      ...bounds,
      shrinkToCell: isShrinkableHubLeaf(leaf),
    });
  }

  const boxes = [...byId.values()];
  if (boxes.length === 0) {
    return emptyGrid(contradictions);
  }

  // Full leaf (and placeholder) bounds drive breaks — including shrink slots.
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

    if (box.shrinkToCell && (colEnd > col || rowEnd > row)) {
      placements.push({
        id: box.id,
        col: Math.floor((col + colEnd) / 2),
        row: Math.floor((row + rowEnd) / 2),
      });
      continue;
    }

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
    contradictions,
  };
}
