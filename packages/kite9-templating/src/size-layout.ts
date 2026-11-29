/**
 * Fill {@link LayoutData.sizing} from authored CSS and measured boxes.
 * Call after RHD placement and before routing.
 */

import { Direction } from "@kite9/model";
import type {
  BoxInsets,
  Diagram,
  DiagramElement,
  GridSize,
  LayoutData,
  LayoutPlacement,
  Rectangular,
  RectangularConnectedSize,
  Size,
  SizedRectangular,
} from "@kite9/model";
import {
  authoredCssMins,
  authoredCssSize,
  type ElementSizer,
} from "@kite9/size";

/** Floor for a content track before occupants and diagram minimums (px). */
const MIN_TRACK = 40;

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

function findById(root: DiagramElement, id: string): DiagramElement | null {
  if (root.getID() === id) return root;
  const rect = root as Partial<Rectangular>;
  if (typeof rect.getContents !== "function") return null;
  for (const child of rect.getContents()) {
    const hit = findById(child, id);
    if (hit) return hit;
  }
  return null;
}

function isCell(
  p: LayoutPlacement,
): p is Extract<LayoutPlacement, { col: number; row: number }> {
  return "col" in p && "row" in p;
}

function occupied(size: Size, margin?: BoxInsets): Size {
  return {
    w: size.w + (margin?.left ?? 0) + (margin?.right ?? 0),
    h: size.h + (margin?.top ?? 0) + (margin?.bottom ?? 0),
  };
}

/** Split `extra` px across content tracks (leftover on the last). */
function growContentTracks(sizes: number[], extra: number): void {
  if (extra <= 0 || sizes.length === 0) return;
  const each = Math.floor(extra / sizes.length);
  let rem = extra - each * sizes.length;
  for (let i = 0; i < sizes.length; i++) {
    sizes[i] = (sizes[i] ?? 0) + each + (rem > 0 ? 1 : 0);
    if (rem > 0) rem -= 1;
  }
}

/**
 * Position snapshot → same snapshot with {@link LayoutData.sizing}.
 * Single-cell tracks grow to the occupant's size plus margin, then leftover
 * diagram `min-width` / `min-height` is split across those tracks.
 */
export function sizeLayout(
  diagram: Diagram,
  layout: LayoutData,
  sizer: ElementSizer,
): LayoutData {
  const elements: RectangularConnectedSize[] = [];
  const cells = layout.placements.filter(isCell);

  for (const p of cells) {
    const de = findById(diagram, p.id);
    if (!de) continue;
    const size = authoredCssSize(de) ?? sizer.measure(de);
    const margin = readMargins(de);
    elements.push({
      id: p.id,
      size,
      ...(margin ? { margin } : {}),
    });
  }

  const cols = Math.max(1, layout.grid.contentCols);
  const rows = Math.max(1, layout.grid.contentRows);
  const contentColSizes = Array.from({ length: cols }, () => MIN_TRACK);
  const contentRowSizes = Array.from({ length: rows }, () => MIN_TRACK);

  for (const p of cells) {
    const el = elements.find((e) => e.id === p.id);
    if (!el?.size) continue;
    const occ = occupied(el.size, el.margin);
    const colEnd = p.colEnd ?? p.col;
    const rowEnd = p.rowEnd ?? p.row;
    if (colEnd === p.col) {
      const i = p.col - 1;
      if (i >= 0 && i < contentColSizes.length) {
        contentColSizes[i] = Math.max(contentColSizes[i]!, Math.ceil(occ.w));
      }
    }
    if (rowEnd === p.row) {
      const i = p.row - 1;
      if (i >= 0 && i < contentRowSizes.length) {
        contentRowSizes[i] = Math.max(contentRowSizes[i]!, Math.ceil(occ.h));
      }
    }
  }

  const mins = authoredCssMins(diagram);
  const grid: GridSize = {
    contentColSizes,
    contentRowSizes,
    colSizes: [...contentColSizes],
    rowSizes: [...contentRowSizes],
    minCol: MIN_TRACK,
    minRow: MIN_TRACK,
    ...(mins?.w != null ? { minWidth: mins.w } : {}),
    ...(mins?.h != null ? { minHeight: mins.h } : {}),
  };

  if (grid.minWidth != null && grid.minWidth > 0) {
    const sum = grid.colSizes.reduce((a, b) => a + b, 0);
    if (sum < grid.minWidth) {
      growContentTracks(grid.contentColSizes, grid.minWidth - sum);
      grid.colSizes = [...grid.contentColSizes];
    }
  }
  if (grid.minHeight != null && grid.minHeight > 0) {
    const sum = grid.rowSizes.reduce((a, b) => a + b, 0);
    if (sum < grid.minHeight) {
      growContentTracks(grid.contentRowSizes, grid.minHeight - sum);
      grid.rowSizes = [...grid.contentRowSizes];
    }
  }

  return { ...layout, sizing: { grid, elements } };
}
