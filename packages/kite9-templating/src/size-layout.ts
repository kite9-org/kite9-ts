/**
 * Fill {@link LayoutData.sizing} and subdivide the position grid.
 * Container padding becomes tracks inside the border; container margin
 * becomes tracks outside it. The glyph stays one track, sized to its box
 * plus its own margin.
 *
 * Call after RHD placement and before routing.
 */

import { Direction, Layout } from "@kite9/model";
import type {
  BoxInsets,
  Diagram,
  DiagramElement,
  GridSize,
  LayoutData,
  LayoutPlacement,
  Rectangular,
  RectangularConnectedLayoutPlacement,
  RectangularConnectedSize,
  SizedRectangular,
} from "@kite9/model";
import {
  authoredCssMins,
  authoredCssSize,
  type ElementSizer,
} from "@kite9/size";

/** Floor for a leaf track before diagram minimums (px). Padding tracks are not floored. */
const MIN_TRACK = 40;

type Cell = {
  col: number;
  row: number;
  colEnd?: number;
  rowEnd?: number;
};

type Block = {
  cols: number;
  rows: number;
  colSizes: number[];
  rowSizes: number[];
  placements: Record<string, Cell>;
};

function ceilPx(n: number): number {
  return Math.max(1, Math.ceil(n));
}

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

function readPadding(de: DiagramElement): BoxInsets {
  const sized = de as Partial<SizedRectangular>;
  if (typeof sized.getPadding !== "function") {
    return { top: 0, right: 0, bottom: 0, left: 0 };
  }
  return {
    top: Math.ceil(sized.getPadding(Direction.UP) || 0),
    right: Math.ceil(sized.getPadding(Direction.RIGHT) || 0),
    bottom: Math.ceil(sized.getPadding(Direction.DOWN) || 0),
    left: Math.ceil(sized.getPadding(Direction.LEFT) || 0),
  };
}

function layoutOf(de: DiagramElement): Layout | null {
  const rect = de as Partial<Rectangular>;
  if (typeof rect.getLayout !== "function") return null;
  return rect.getLayout();
}

function isCell(
  p: LayoutPlacement,
): p is RectangularConnectedLayoutPlacement {
  return "col" in p && "row" in p;
}

function offsetPlacements(
  placements: Record<string, Cell>,
  colOff: number,
  rowOff: number,
): Record<string, Cell> {
  const out: Record<string, Cell> = {};
  for (const [id, p] of Object.entries(placements)) {
    out[id] = {
      col: p.col + colOff,
      row: p.row + rowOff,
      ...(p.colEnd != null ? { colEnd: p.colEnd + colOff } : {}),
      ...(p.rowEnd != null ? { rowEnd: p.rowEnd + rowOff } : {}),
    };
  }
  return out;
}

function mergeTrackSizes(into: number[], from: number[], offset: number): void {
  for (let i = 0; i < from.length; i++) {
    const idx = offset + i;
    into[idx] = Math.max(into[idx] ?? 0, from[i] ?? 0);
  }
}

/** Padding tracks inside the border. The container span covers them and the children. */
function withPaddingChrome(container: DiagramElement, block: Block): Block {
  const pad = readPadding(container);
  const id = container.getID();
  let { cols, rows, colSizes, rowSizes, placements } = block;
  const { [id]: _self, ...childPlacements } = placements;
  void _self;
  placements = childPlacements;

  if (pad.left > 0) {
    colSizes = [pad.left, ...colSizes];
    placements = offsetPlacements(placements, 1, 0);
    cols += 1;
  }
  if (pad.right > 0) {
    colSizes = [...colSizes, pad.right];
    cols += 1;
  }
  if (pad.top > 0) {
    rowSizes = [pad.top, ...rowSizes];
    placements = offsetPlacements(placements, 0, 1);
    rows += 1;
  }
  if (pad.bottom > 0) {
    rowSizes = [...rowSizes, pad.bottom];
    rows += 1;
  }

  placements[id] = {
    col: 1,
    row: 1,
    ...(cols > 1 ? { colEnd: cols } : {}),
    ...(rows > 1 ? { rowEnd: rows } : {}),
  };
  return { cols, rows, placements, colSizes, rowSizes };
}

/** Margin tracks outside the border. The container span does not cover them. */
function withMarginChrome(container: DiagramElement, block: Block): Block {
  const margin = readMargins(container);
  if (!margin) return block;

  let { cols, rows, colSizes, rowSizes, placements } = block;
  if (margin.left > 0) {
    colSizes = [margin.left, ...colSizes];
    placements = offsetPlacements(placements, 1, 0);
    cols += 1;
  }
  if (margin.right > 0) {
    colSizes = [...colSizes, margin.right];
    cols += 1;
  }
  if (margin.top > 0) {
    rowSizes = [margin.top, ...rowSizes];
    placements = offsetPlacements(placements, 0, 1);
    rows += 1;
  }
  if (margin.bottom > 0) {
    rowSizes = [...rowSizes, margin.bottom];
    rows += 1;
  }
  return { cols, rows, placements, colSizes, rowSizes };
}

function withContainerChrome(container: DiagramElement, block: Block): Block {
  return withMarginChrome(container, withPaddingChrome(container, block));
}

function fillEmptyTracks(sizes: number[]): void {
  for (let i = 0; i < sizes.length; i++) {
    if ((sizes[i] ?? 0) <= 0) sizes[i] = MIN_TRACK;
  }
}

function concatBlocks(
  items: { block: Block }[],
  horizontal: boolean,
): Block {
  if (items.length === 0) {
    return {
      cols: 1,
      rows: 1,
      colSizes: [MIN_TRACK],
      rowSizes: [MIN_TRACK],
      placements: {},
    };
  }
  if (horizontal) {
    const cols = items.reduce((s, it) => s + it.block.cols, 0);
    const rows = Math.max(...items.map((it) => it.block.rows), 1);
    const colSizes = Array.from({ length: cols }, () => 0);
    const rowSizes = Array.from({ length: rows }, () => 0);
    const placements: Record<string, Cell> = {};
    let col = 0;
    for (const it of items) {
      Object.assign(placements, offsetPlacements(it.block.placements, col, 0));
      mergeTrackSizes(colSizes, it.block.colSizes, col);
      mergeTrackSizes(rowSizes, it.block.rowSizes, 0);
      col += it.block.cols;
    }
    fillEmptyTracks(colSizes);
    fillEmptyTracks(rowSizes);
    return { cols, rows, placements, colSizes, rowSizes };
  }

  const rows = items.reduce((s, it) => s + it.block.rows, 0);
  const cols = Math.max(...items.map((it) => it.block.cols), 1);
  const colSizes = Array.from({ length: cols }, () => 0);
  const rowSizes = Array.from({ length: rows }, () => 0);
  const placements: Record<string, Cell> = {};
  let row = 0;
  for (const it of items) {
    Object.assign(placements, offsetPlacements(it.block.placements, 0, row));
    mergeTrackSizes(rowSizes, it.block.rowSizes, row);
    mergeTrackSizes(colSizes, it.block.colSizes, 0);
    row += it.block.rows;
  }
  fillEmptyTracks(colSizes);
  fillEmptyTracks(rowSizes);
  return { cols, rows, placements, colSizes, rowSizes };
}

/** Split `extra` px across tracks (leftover on the last). */
function growContentTracks(sizes: number[], extra: number): void {
  if (extra <= 0 || sizes.length === 0) return;
  const each = Math.floor(extra / sizes.length);
  let rem = extra - each * sizes.length;
  for (let i = 0; i < sizes.length; i++) {
    sizes[i] = (sizes[i] ?? 0) + each + (rem > 0 ? 1 : 0);
    if (rem > 0) rem -= 1;
  }
}

/** Grow `sizes[from, to)` until it sums to at least `need`. */
function growTrackRange(sizes: number[], from: number, to: number, need: number): void {
  if (to <= from || need <= 0) return;
  const slice = sizes.slice(from, to);
  let sum = 0;
  for (const n of slice) sum += n ?? 0;
  growContentTracks(slice, need - sum);
  for (let i = 0; i < slice.length; i++) sizes[from + i] = slice[i] ?? 0;
}

/** Spread `extra` whole tracks across `splits[from..to]` (leftover on the first). */
function distributeExtra(
  splits: number[],
  from: number,
  to: number,
  extra: number,
): void {
  if (extra <= 0) return;
  const n = to - from + 1;
  if (n <= 0) return;
  const each = Math.floor(extra / n);
  let rem = extra - each * n;
  for (let i = from; i <= to; i++) {
    splits[i] = (splits[i] ?? 0) + each + (rem > 0 ? 1 : 0);
    if (rem > 0) rem -= 1;
  }
}

/**
 * Position snapshot → subdivided grid plus {@link LayoutData.sizing}.
 * Nested containers gain a padding track and a margin track on each side.
 */
export function sizeLayout(
  diagram: Diagram,
  layout: LayoutData,
  sizer: ElementSizer,
): LayoutData {
  const elements: RectangularConnectedSize[] = [];
  const placed = new Map<string, RectangularConnectedLayoutPlacement>();
  for (const p of layout.placements) {
    if (isCell(p)) placed.set(p.id, p);
  }

  function rhdOf(id: string): RectangularConnectedLayoutPlacement | undefined {
    return placed.get(id);
  }

  function isLayoutNode(de: Rectangular): boolean {
    if (rhdOf(de.getID())) return true;
    return layoutChildren(de).length > 0;
  }

  function layoutChildren(de: DiagramElement): Rectangular[] {
    const rect = de as Partial<Rectangular>;
    if (typeof rect.getContents !== "function") return [];
    const out: Rectangular[] = [];
    for (const child of rect.getContents()) {
      const r = child as Partial<Rectangular>;
      if (typeof r.getContents !== "function") continue;
      if (typeof child.getID !== "function") continue;
      if (!isLayoutNode(child as Rectangular)) continue;
      out.push(child as Rectangular);
    }
    return out;
  }

  function leafBlock(de: DiagramElement): Block {
    const css = authoredCssSize(de);
    const measured = sizer.measure(de);
    const w = ceilPx(css?.w ?? measured.w);
    const h = ceilPx(css?.h ?? measured.h);
    const margin = readMargins(de);
    const occW = w + (margin?.left ?? 0) + (margin?.right ?? 0);
    const occH = h + (margin?.top ?? 0) + (margin?.bottom ?? 0);
    elements.push({
      id: de.getID(),
      ...(css ? { size: { w: css.w, h: css.h } } : { size: { w, h } }),
      ...(margin ? { margin } : {}),
    });
    return {
      cols: 1,
      rows: 1,
      colSizes: [Math.max(MIN_TRACK, occW)],
      rowSizes: [Math.max(MIN_TRACK, occH)],
      placements: { [de.getID()]: { col: 1, row: 1 } },
    };
  }

  function orderAlong(
    parent: DiagramElement,
    items: { de: Rectangular; block: Block }[],
    horizontal: boolean,
  ): { de: Rectangular; block: Block }[] {
    const l = layoutOf(parent);
    const reverse = l === Layout.LEFT || l === Layout.UP;
    const key = (de: Rectangular) => {
      const p = rhdOf(de.getID());
      if (!p) return null;
      return horizontal ? p.col : p.row;
    };
    const keys = items.map((it) => key(it.de));
    const distinct = new Set(keys.filter((k) => k != null));
    if (distinct.size > 1) {
      return [...items].sort((a, b) => (key(a.de) ?? 0) - (key(b.de) ?? 0));
    }
    return reverse ? [...items].reverse() : items;
  }

  function blockFor(de: DiagramElement): Block {
    const kids = layoutChildren(de);
    if (kids.length === 0) {
      if (de === diagram) {
        return {
          cols: 1,
          rows: 1,
          colSizes: [MIN_TRACK],
          rowSizes: [MIN_TRACK],
          placements: {},
        };
      }
      return leafBlock(de);
    }
    const items = kids.map((child) => ({ de: child, block: blockFor(child) }));
    const l = layoutOf(de);
    let combined: Block;
    if (items.length === 1) {
      combined = items[0]!.block;
    } else if (
      l === Layout.GRID ||
      // RHD already placed every child (including cross-axis spans like c
      // under a left-row in a down stack). Honour those cells via tiling
      // instead of axis concat, which would pin the narrow sibling to track 1.
      items.every((it) => rhdOf(it.de.getID()) != null)
    ) {
      combined = tileBlocks(items);
    } else {
      const horizontal =
        l === Layout.LEFT ||
        l === Layout.RIGHT ||
        l === Layout.HORIZONTAL ||
        l == null;
      const vertical =
        l === Layout.UP || l === Layout.DOWN || l === Layout.VERTICAL;
      if (!horizontal && !vertical && hasDistinctCells(items)) {
        combined = tileBlocks(items);
      } else {
        const axis = vertical ? false : horizontal;
        combined = concatBlocks(orderAlong(de, items, axis), axis);
      }
    }
    return withContainerChrome(de, combined);
  }

  function hasDistinctCells(items: { de: Rectangular }[]): boolean {
    const keys = new Set(
      items.map((it) => {
        const p = rhdOf(it.de.getID());
        return p ? `${p.col}:${p.row}` : "";
      }),
    );
    keys.delete("");
    return keys.size > 1;
  }

  function tileBlocks(items: { de: Rectangular; block: Block }[]): Block {
    const spanOf = (de: Rectangular) =>
      rhdOf(de.getID()) ?? { id: de.getID(), col: 1, row: 1 };
    const covered = (from: number, to: number | undefined): number[] => {
      const end = to ?? from;
      const out: number[] = [];
      for (let i = from; i <= end; i++) out.push(i);
      return out;
    };
    const cols = [
      ...new Set(items.flatMap((it) => covered(spanOf(it.de).col, spanOf(it.de).colEnd))),
    ].sort((a, b) => a - b);
    const rows = [
      ...new Set(items.flatMap((it) => covered(spanOf(it.de).row, spanOf(it.de).rowEnd))),
    ].sort((a, b) => a - b);
    const colIndex = new Map(cols.map((c, i) => [c, i]));
    const rowIndex = new Map(rows.map((r, i) => [r, i]));
    const colSplit = Array.from({ length: cols.length }, () => 1);
    const rowSplit = Array.from({ length: rows.length }, () => 1);
    for (const it of items) {
      const s = spanOf(it.de);
      const ci = colIndex.get(s.col) ?? 0;
      const ri = rowIndex.get(s.row) ?? 0;
      if ((s.colEnd ?? s.col) === s.col) {
        colSplit[ci] = Math.max(colSplit[ci]!, it.block.cols);
      }
      if ((s.rowEnd ?? s.row) === s.row) {
        rowSplit[ri] = Math.max(rowSplit[ri]!, it.block.rows);
      }
    }
    // A multi-track block that already spans several RHD cells still needs
    // enough physical tracks under that span (e.g. row over bl|br, stack beside side).
    // Spread extras across the span so each neighbor cell gets a fair share —
    // dumping into the first cell parks the far neighbor past the container.
    const sumRange = (splits: number[], from: number, to: number): number => {
      let n = 0;
      for (let i = from; i <= to; i++) n += splits[i] ?? 0;
      return n;
    };
    for (const it of items) {
      const s = spanOf(it.de);
      const cIndex = colIndex.get(s.col) ?? 0;
      const rIndex = rowIndex.get(s.row) ?? 0;
      const cEndIndex = colIndex.get(s.colEnd ?? s.col) ?? cIndex;
      const rEndIndex = rowIndex.get(s.rowEnd ?? s.row) ?? rIndex;
      const colHave = sumRange(colSplit, cIndex, cEndIndex);
      if (it.block.cols > colHave) {
        distributeExtra(colSplit, cIndex, cEndIndex, it.block.cols - colHave);
      }
      const rowHave = sumRange(rowSplit, rIndex, rEndIndex);
      if (it.block.rows > rowHave) {
        distributeExtra(rowSplit, rIndex, rEndIndex, it.block.rows - rowHave);
      }
    }
    const colStart: number[] = [];
    const rowStart: number[] = [];
    let acc = 0;
    for (const n of colSplit) {
      colStart.push(acc);
      acc += n;
    }
    const totalCols = acc;
    acc = 0;
    for (const n of rowSplit) {
      rowStart.push(acc);
      acc += n;
    }
    const totalRows = acc;
    const colSizes = Array.from({ length: totalCols }, () => 0);
    const rowSizes = Array.from({ length: totalRows }, () => 0);
    const placements: Record<string, Cell> = {};
    const colSpans: { from: number; to: number; need: number }[] = [];
    const rowSpans: { from: number; to: number; need: number }[] = [];
    for (const it of items) {
      const s = spanOf(it.de);
      const cIndex = colIndex.get(s.col) ?? 0;
      const rIndex = rowIndex.get(s.row) ?? 0;
      const cEndIndex = colIndex.get(s.colEnd ?? s.col) ?? cIndex;
      const rEndIndex = rowIndex.get(s.rowEnd ?? s.row) ?? rIndex;
      const c0 = colStart[cIndex] ?? 0;
      const r0 = rowStart[rIndex] ?? 0;
      const endCol = (colStart[cEndIndex] ?? 0) + (colSplit[cEndIndex] ?? 1);
      const endRow = (rowStart[rEndIndex] ?? 0) + (rowSplit[rEndIndex] ?? 1);
      Object.assign(placements, offsetPlacements(it.block.placements, c0, r0));
      const self = placements[it.de.getID()];
      if (self) {
        // Glyphs are one cell in their block — extend across the subdivided
        // RHD span. Container chrome already has its own span; leave it.
        if ((self.colEnd ?? self.col) === self.col && endCol > self.col) {
          self.colEnd = endCol;
        }
        if ((self.rowEnd ?? self.row) === self.row && endRow > self.row) {
          self.rowEnd = endRow;
        }
      }
      // A one-track glyph covering several physical tracks (RHD span or a
      // neighbor under a subdivided container) must not dump its size onto
      // the first track. A multi-track block keeps every internal track.
      if (it.block.cols !== 1) {
        mergeTrackSizes(colSizes, it.block.colSizes, c0);
      } else if (endCol - c0 > 1) {
        colSpans.push({ from: c0, to: endCol, need: it.block.colSizes[0] ?? 0 });
      } else {
        mergeTrackSizes(colSizes, it.block.colSizes, c0);
      }
      if (it.block.rows !== 1) {
        mergeTrackSizes(rowSizes, it.block.rowSizes, r0);
      } else if (endRow - r0 > 1) {
        rowSpans.push({ from: r0, to: endRow, need: it.block.rowSizes[0] ?? 0 });
      } else {
        mergeTrackSizes(rowSizes, it.block.rowSizes, r0);
      }
    }
    fillEmptyTracks(colSizes);
    fillEmptyTracks(rowSizes);
    for (const span of colSpans) growTrackRange(colSizes, span.from, span.to, span.need);
    for (const span of rowSpans) growTrackRange(rowSizes, span.from, span.to, span.need);
    return {
      cols: totalCols,
      rows: totalRows,
      colSizes,
      rowSizes,
      placements,
    };
  }

  const block = blockFor(diagram);
  delete block.placements[diagram.getID()];

  const colSizes = [...block.colSizes];
  const rowSizes = [...block.rowSizes];
  const mins = authoredCssMins(diagram);
  if (mins?.w != null && mins.w > 0) {
    const sum = colSizes.reduce((a, b) => a + b, 0);
    if (sum < mins.w) growContentTracks(colSizes, mins.w - sum);
  }
  if (mins?.h != null && mins.h > 0) {
    const sum = rowSizes.reduce((a, b) => a + b, 0);
    if (sum < mins.h) growContentTracks(rowSizes, mins.h - sum);
  }

  const grid: GridSize = {
    contentColSizes: colSizes,
    contentRowSizes: rowSizes,
    colSizes: [...colSizes],
    rowSizes: [...rowSizes],
    minCol: MIN_TRACK,
    minRow: MIN_TRACK,
    ...(mins?.w != null ? { minWidth: mins.w } : {}),
    ...(mins?.h != null ? { minHeight: mins.h } : {}),
  };

  const placements: LayoutPlacement[] = [
    ...Object.entries(block.placements).map(([id, p]) => ({ id, ...p })),
    ...layout.placements.filter((p) => !isCell(p)),
  ];

  return {
    ...layout,
    grid: { contentCols: block.cols, contentRows: block.rows },
    placements,
    sizing: { grid, elements },
  };
}
