/**
 * Naive RHD placement → {@link LayoutData}: quantize unit-square leaf bounds
 * into content grid cells (same relative space the positions PNG scaled).
 */

import { Direction } from "@kite9/model";
import type {
  BoxInsets,
  DiagramElement,
  GridLayout,
  LayoutData,
  LayoutPlacement,
  SizedRectangular,
} from "@kite9/model";
import type { ElementSizer } from "@kite9/size";
import { isConnectedRectangular } from "./common/elements/TypeGuards.js";
import type { LayoutResult } from "./layout.js";
import { LogicException } from "./logging/LogicException.js";
import {
  isCompoundGroup,
  isLeafGroup,
  type Group,
} from "./planarization/rhd/grouping/basic/group/Group.js";
import type { LeafGroup } from "./planarization/rhd/grouping/basic/group/LeafGroup.js";
import { PositionRoutingInfo } from "./planarization/rhd/position/PositionRoutingInfo.js";
import type { PositionRoutableHandler2D } from "./planarization/rhd/position/PositionRoutableHandler2D.js";

export const DEFAULT_MIN = 40;

type LeafBox = {
  id: string;
  de: DiagramElement;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  margin?: BoxInsets;
  contentW: number;
  contentH: number;
};

function readMargins(de: DiagramElement): BoxInsets | undefined {
  const sized = de as Partial<SizedRectangular>;
  if (typeof sized.getMargin !== "function") return undefined;
  const margin: BoxInsets = {
    top: sized.getMargin(Direction.UP),
    right: sized.getMargin(Direction.RIGHT),
    bottom: sized.getMargin(Direction.DOWN),
    left: sized.getMargin(Direction.LEFT),
  };
  if (
    margin.top === 0 &&
    margin.right === 0 &&
    margin.bottom === 0 &&
    margin.left === 0
  ) {
    return undefined;
  }
  return margin;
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

function emptyGrid(): LayoutData {
  const sizes = [DEFAULT_MIN];
  const grid: GridLayout = {
    contentCols: 1,
    contentRows: 1,
    gutter: 0,
    minCol: DEFAULT_MIN,
    minRow: DEFAULT_MIN,
    contentColSizes: [...sizes],
    contentRowSizes: [...sizes],
    colSizes: [...sizes],
    rowSizes: [...sizes],
  };
  return { grid, placements: [] };
}

function buildPhysicalGrid(
  contentCols: number,
  contentRows: number,
  contentColSizes: number[],
  contentRowSizes: number[],
): GridLayout {
  const colSizes = Array.from(
    { length: contentCols },
    (_, i) => contentColSizes[i] ?? DEFAULT_MIN,
  );
  const rowSizes = Array.from(
    { length: contentRows },
    (_, i) => contentRowSizes[i] ?? DEFAULT_MIN,
  );
  return {
    contentCols,
    contentRows,
    gutter: 0,
    minCol: DEFAULT_MIN,
    minRow: DEFAULT_MIN,
    contentColSizes: [...colSizes],
    contentRowSizes: [...rowSizes],
    colSizes,
    rowSizes,
  };
}

/**
 * Convert an RHD {@link LayoutResult} into paint {@link LayoutData}.
 *
 * Leaf groups for glyphs are usually temporary hubs (`ConnectedGroupLinkNode`);
 * the paint element is {@link LeafGroup.container}. Multiple leaves that share
 * a container (directed hubs) have their unit-square bounds unioned.
 */
export function rhdToLayoutData(
  result: LayoutResult,
  sizer: ElementSizer,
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
  const rh: PositionRoutableHandler2D = result.routable;

  for (const leaf of leaves) {
    const container = leaf.container;
    if (!isConnectedRectangular(container)) continue;

    const pri = rh.getPlacedPosition(leaf);
    if (!(pri instanceof PositionRoutingInfo)) {
      throw new LogicException(
        `rhdToLayoutData: no PositionRoutingInfo for leaf ${leaf.groupNumber}`,
      );
    }

    const id = container.getID();
    const existing = byId.get(id);
    if (existing) {
      existing.minX = Math.min(existing.minX, pri.getMinX());
      existing.maxX = Math.max(existing.maxX, pri.getMaxX());
      existing.minY = Math.min(existing.minY, pri.getMinY());
      existing.maxY = Math.max(existing.maxY, pri.getMaxY());
      continue;
    }

    const measured = sizer.measure(container);
    const margin = readMargins(container);
    byId.set(id, {
      id,
      de: container,
      minX: pri.getMinX(),
      maxX: pri.getMaxX(),
      minY: pri.getMinY(),
      maxY: pri.getMaxY(),
      margin,
      contentW: measured.w,
      contentH: measured.h,
    });
  }

  const boxes = [...byId.values()];
  if (boxes.length === 0) {
    return emptyGrid();
  }

  const xBreaks = uniqueSorted(boxes.flatMap((b) => [b.minX, b.maxX]));
  const yBreaks = uniqueSorted(boxes.flatMap((b) => [b.minY, b.maxY]));
  const contentCols = Math.max(1, xBreaks.length - 1);
  const contentRows = Math.max(1, yBreaks.length - 1);

  const colSizes = Array.from({ length: contentCols }, () => DEFAULT_MIN);
  const rowSizes = Array.from({ length: contentRows }, () => DEFAULT_MIN);

  const placements: LayoutPlacement[] = [];

  for (const box of boxes) {
    const col = edgeIndex(xBreaks, box.minX);
    const colEndExcl = edgeIndex(xBreaks, box.maxX);
    const row = edgeIndex(yBreaks, box.minY);
    const rowEndExcl = edgeIndex(yBreaks, box.maxY);

    const occW =
      box.contentW + (box.margin?.left ?? 0) + (box.margin?.right ?? 0);
    const occH =
      box.contentH + (box.margin?.top ?? 0) + (box.margin?.bottom ?? 0);

    for (let c = col; c < colEndExcl; c++) {
      colSizes[c - 1] = Math.max(colSizes[c - 1]!, Math.ceil(occW));
    }
    for (let r = row; r < rowEndExcl; r++) {
      rowSizes[r - 1] = Math.max(rowSizes[r - 1]!, Math.ceil(occH));
    }

    const placement: LayoutPlacement = {
      id: box.id,
      col,
      row,
      ...(colEndExcl - col > 1 ? { colEnd: colEndExcl } : {}),
      ...(rowEndExcl - row > 1 ? { rowEnd: rowEndExcl } : {}),
      ...(box.margin ? { margin: box.margin } : {}),
    };
    placements.push(placement);
  }

  placements.sort((a, b) => a.id.localeCompare(b.id));

  return {
    grid: buildPhysicalGrid(contentCols, contentRows, colSizes, rowSizes),
    placements,
  };
}
