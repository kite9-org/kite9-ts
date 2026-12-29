/**
 * Fill {@link LayoutData.sizing} and subdivide the position grid.
 * Positioning columns and rows stay shared bands. Container padding becomes
 * tracks inside the border; container margin becomes tracks outside it, both
 * inserted at the container edge. The glyph stays one content track, sized to
 * its box plus its own margin.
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

/** One physical track. `band` is the positioning column or row, or null for chrome. */
type AxisSlot = {
  band: number | null;
  size: number;
};

type Block = {
  cols: number;
  rows: number;
  colSizes: number[];
  rowSizes: number[];
  placements: Record<string, Cell>;
  colSlots: AxisSlot[];
  rowSlots: AxisSlot[];
  leaf: boolean;
};

function slotsFromSizes(sizes: number[], band: number | null): AxisSlot[] {
  return sizes.map((size) => ({ band, size }));
}

type Boundary = {
  /** Chrome of containers that end on the previous band. */
  trail: number[];
  /** Chrome of containers that start on this band. */
  lead: number[];
};

type AxisPlan = {
  bands: number[];
  slots: AxisSlot[];
  bandStart: Map<number, number>;
  bandEnd: Map<number, number>;
  beforeStart: Map<number, number>;
  before: Map<number, Boundary>;
  afterStart: number;
  afterTrail: number[];
};

/** Align chrome to the content edge: extra leading tracks stay outside. */
function mergeLeading(into: number[], from: number[]): number[] {
  const n = Math.max(into.length, from.length);
  const out = Array.from({ length: n }, () => 0);
  for (let i = 0; i < into.length; i++) {
    out[n - into.length + i] = into[i] ?? 0;
  }
  for (let i = 0; i < from.length; i++) {
    const idx = n - from.length + i;
    out[idx] = Math.max(out[idx] ?? 0, from[i] ?? 0);
  }
  return out;
}

/** Align chrome to the content edge: extra trailing tracks stay outside. */
function mergeTrailing(into: number[], from: number[]): number[] {
  const n = Math.max(into.length, from.length);
  return Array.from({ length: n }, (_, i) => Math.max(into[i] ?? 0, from[i] ?? 0));
}

type IndexedGroup = {
  band: number;
  indexes: number[];
  after: number[];
};

function groupBandSlots(slots: AxisSlot[]): {
  leading: number[];
  bands: IndexedGroup[];
  trailing: number[];
} {
  let i = 0;
  const leading: number[] = [];
  while (i < slots.length && slots[i]!.band == null) {
    leading.push(i);
    i += 1;
  }
  const bands: IndexedGroup[] = [];
  while (i < slots.length && slots[i]!.band != null) {
    const band = slots[i]!.band!;
    const indexes: number[] = [];
    while (i < slots.length && slots[i]!.band === band) {
      indexes.push(i);
      i += 1;
    }
    const after: number[] = [];
    while (i < slots.length && slots[i]!.band == null) {
      after.push(i);
      i += 1;
    }
    if (i >= slots.length) {
      bands.push({ band, indexes, after: [] });
      return { leading, bands, trailing: after };
    }
    bands.push({ band, indexes, after });
  }
  return { leading, bands, trailing: [] };
}

function sizesAt(slots: AxisSlot[], indexes: number[]): number[] {
  return indexes.map((i) => slots[i]?.size ?? 0);
}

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
  const colSlots = block.colSlots.slice();
  const rowSlots = block.rowSlots.slice();
  if (pad.left > 0) colSlots.unshift({ band: null, size: pad.left });
  if (pad.right > 0) colSlots.push({ band: null, size: pad.right });
  if (pad.top > 0) rowSlots.unshift({ band: null, size: pad.top });
  if (pad.bottom > 0) rowSlots.push({ band: null, size: pad.bottom });
  return { cols, rows, placements, colSizes, rowSizes, colSlots, rowSlots, leaf: false };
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
  const colSlots = block.colSlots.slice();
  const rowSlots = block.rowSlots.slice();
  if (margin.left > 0) colSlots.unshift({ band: null, size: margin.left });
  if (margin.right > 0) colSlots.push({ band: null, size: margin.right });
  if (margin.top > 0) rowSlots.unshift({ band: null, size: margin.top });
  if (margin.bottom > 0) rowSlots.push({ band: null, size: margin.bottom });
  return { cols, rows, placements, colSizes, rowSizes, colSlots, rowSlots, leaf: false };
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
      colSlots: [{ band: null, size: MIN_TRACK }],
      rowSlots: [{ band: null, size: MIN_TRACK }],
      leaf: false,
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
    return {
      cols,
      rows,
      placements,
      colSizes,
      rowSizes,
      colSlots: slotsFromSizes(colSizes, null),
      rowSlots: slotsFromSizes(rowSizes, null),
      leaf: false,
    };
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
  return {
    cols,
    rows,
    placements,
    colSizes,
    rowSizes,
    colSlots: slotsFromSizes(colSizes, null),
    rowSlots: slotsFromSizes(rowSizes, null),
    leaf: false,
  };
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

  /**
   * Own RHD cell, or the union of placed contents when the container itself
   * was never given a cell. Sizing a container from its contents is enough
   * to place it beside a sibling.
   */
  function placedSpan(
    de: Rectangular,
  ): RectangularConnectedLayoutPlacement | undefined {
    const own = rhdOf(de.getID());
    if (own) return own;
    let col = Infinity;
    let row = Infinity;
    let colEnd = -Infinity;
    let rowEnd = -Infinity;
    let any = false;
    for (const child of layoutChildren(de)) {
      const span = placedSpan(child);
      if (!span) continue;
      any = true;
      col = Math.min(col, span.col);
      row = Math.min(row, span.row);
      colEnd = Math.max(colEnd, span.colEnd ?? span.col);
      rowEnd = Math.max(rowEnd, span.rowEnd ?? span.row);
    }
    if (!any) return undefined;
    return {
      id: de.getID(),
      col,
      row,
      ...(colEnd > col ? { colEnd } : {}),
      ...(rowEnd > row ? { rowEnd } : {}),
    };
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
    const colSize = Math.max(MIN_TRACK, occW);
    const rowSize = Math.max(MIN_TRACK, occH);
    return {
      cols: 1,
      rows: 1,
      colSizes: [colSize],
      rowSizes: [rowSize],
      placements: { [de.getID()]: { col: 1, row: 1 } },
      colSlots: [{ band: null, size: colSize }],
      rowSlots: [{ band: null, size: rowSize }],
      leaf: true,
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
      const p = placedSpan(de);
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
          colSlots: [{ band: null, size: MIN_TRACK }],
          rowSlots: [{ band: null, size: MIN_TRACK }],
          leaf: false,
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
      items.every((it) => placedSpan(it.de) != null)
    ) {
      combined = tileBlocks(items, de === diagram);
    } else {
      const horizontal =
        l === Layout.LEFT ||
        l === Layout.RIGHT ||
        l === Layout.HORIZONTAL ||
        l == null;
      const vertical =
        l === Layout.UP || l === Layout.DOWN || l === Layout.VERTICAL;
      if (!horizontal && !vertical && hasDistinctCells(items)) {
        combined = tileBlocks(items, de === diagram);
      } else {
        const axis = vertical ? false : horizontal;
        combined = concatBlocks(orderAlong(de, items, axis), axis);
      }
    }
    return withContainerChrome(de, stampContentBands(de, combined));
  }

  /** Single-child containers never tile, so their content tracks still need bands. */
  function stampContentBands(de: DiagramElement, block: Block): Block {
    const span = placedSpan(de as Rectangular);
    if (!span) return block;
    const stamp = (slots: AxisSlot[], from: number, to: number): AxisSlot[] => {
      if (slots.some((slot) => slot.band != null)) return slots;
      const bands: number[] = [];
      for (let b = from; b <= to; b++) bands.push(b);
      if (slots.length === bands.length) {
        return slots.map((slot, i) => ({ band: bands[i]!, size: slot.size }));
      }
      if (slots.length === 1) {
        return [{ band: from, size: slots[0]!.size }];
      }
      return slots;
    };
    return {
      ...block,
      colSlots: stamp(block.colSlots, span.col, span.colEnd ?? span.col),
      rowSlots: stamp(block.rowSlots, span.row, span.rowEnd ?? span.row),
    };
  }

  function hasDistinctCells(items: { de: Rectangular }[]): boolean {
    const keys = new Set(
      items.map((it) => {
        const p = placedSpan(it.de);
        return p ? `${p.col}:${p.row}` : "";
      }),
    );
    keys.delete("");
    return keys.size > 1;
  }

  function tileBlocks(
    items: { de: Rectangular; block: Block }[],
    fullGrid: boolean,
  ): Block {
    const spanOf = (de: Rectangular) =>
      placedSpan(de) ?? { id: de.getID(), col: 1, row: 1 };

    const axisPlan = (
      horizontal: boolean,
      gridCount: number,
    ): AxisPlan => {
      const startOf = (de: Rectangular) =>
        horizontal ? spanOf(de).col : spanOf(de).row;
      const endOf = (de: Rectangular) => {
        const s = spanOf(de);
        return horizontal ? (s.colEnd ?? s.col) : (s.rowEnd ?? s.row);
      };
      let min = Infinity;
      let max = -Infinity;
      for (const it of items) {
        min = Math.min(min, startOf(it.de));
        max = Math.max(max, endOf(it.de));
      }
      if (fullGrid) {
        min = Math.min(min, 1);
        max = Math.max(max, gridCount);
      }
      if (!Number.isFinite(min) || !Number.isFinite(max)) {
        min = 1;
        max = 1;
      }
      const bands: number[] = [];
      for (let b = min; b <= max; b++) bands.push(b);

      const bandTracks = new Map<number, number>();
      for (const b of bands) bandTracks.set(b, 1);
      const before = new Map<number, Boundary>();
      let afterTrail: number[] = [];

      const slotsOf = (block: Block) => (horizontal ? block.colSlots : block.rowSlots);
      const nextBand = (band: number): number | null => {
        const i = bands.indexOf(band);
        return i >= 0 && i + 1 < bands.length ? bands[i + 1]! : null;
      };
      const boundary = (band: number): Boundary => {
        const existing = before.get(band);
        if (existing) return existing;
        const created = { trail: [], lead: [] };
        before.set(band, created);
        return created;
      };
      const addTrail = (band: number | null, sizes: number[]) => {
        if (sizes.length === 0) return;
        if (band == null) afterTrail = mergeTrailing(afterTrail, sizes);
        else {
          const slot = boundary(band);
          slot.trail = mergeTrailing(slot.trail, sizes);
        }
      };
      const addLead = (band: number, sizes: number[]) => {
        if (sizes.length === 0) return;
        const slot = boundary(band);
        slot.lead = mergeLeading(slot.lead, sizes);
      };

      for (const it of items) {
        const slots = slotsOf(it.block);
        if (it.block.leaf) {
          // A leaf occupies every band in its span and does not add tracks.
          continue;
        }
        const groups = groupBandSlots(slots);
        addLead(groups.bands[0]?.band ?? startOf(it.de), sizesAt(slots, groups.leading));
        for (const group of groups.bands) {
          bandTracks.set(
            group.band,
            Math.max(bandTracks.get(group.band) ?? 1, group.indexes.length),
          );
          if (group.after.length > 0) {
            addTrail(nextBand(group.band), sizesAt(slots, group.after));
          }
        }
        if (groups.trailing.length > 0) {
          const last = groups.bands[groups.bands.length - 1]?.band ?? endOf(it.de);
          addTrail(nextBand(last), sizesAt(slots, groups.trailing));
        }
      }

      const slots: AxisSlot[] = [];
      const bandStart = new Map<number, number>();
      const bandEnd = new Map<number, number>();
      const beforeStart = new Map<number, number>();
      for (const band of bands) {
        const chrome = before.get(band) ?? { trail: [], lead: [] };
        beforeStart.set(band, slots.length);
        for (const size of [...chrome.trail, ...chrome.lead]) {
          slots.push({ band: null, size });
        }
        bandStart.set(band, slots.length);
        const tracks = bandTracks.get(band) ?? 1;
        for (let i = 0; i < tracks; i++) slots.push({ band, size: 0 });
        bandEnd.set(band, slots.length);
      }
      const afterStart = slots.length;
      for (const size of afterTrail) slots.push({ band: null, size });

      return {
        bands,
        slots,
        bandStart,
        bandEnd,
        beforeStart,
        before,
        afterStart,
        afterTrail,
      };
    };

    const cols = axisPlan(true, layout.grid.contentCols);
    const rows = axisPlan(false, layout.grid.contentRows);
    const colSizes = cols.slots.map((slot) => slot.size);
    const rowSizes = rows.slots.map((slot) => slot.size);
    const placements: Record<string, Cell> = {};
    const colSpans: { from: number; to: number; need: number }[] = [];
    const rowSpans: { from: number; to: number; need: number }[] = [];

    const mapAxis = (
      plan: AxisPlan,
      slots: AxisSlot[],
      spanStart: number,
      spanEnd: number,
    ): number[] => {
      const mapped = Array.from({ length: slots.length }, () => 0);
      if (slots.length === 1 && slots[0]!.band == null) {
        // Leaf: one track, stretched by the caller across the span bands.
        mapped[0] = plan.bandStart.get(spanStart) ?? 0;
        return mapped;
      }
      const groups = groupBandSlots(slots);
      const placeChrome = (
        indexes: number[],
        parentStart: number,
        parentLen: number,
        leading: boolean,
      ) => {
        const offset = leading ? Math.max(0, parentLen - indexes.length) : 0;
        for (let i = 0; i < indexes.length; i++) {
          mapped[indexes[i]!] = parentStart + offset + i;
        }
      };
      const placeTrail = (indexes: number[], following: number | undefined) => {
        if (following != null) {
          const parent = plan.before.get(following) ?? { trail: [], lead: [] };
          placeChrome(indexes, plan.beforeStart.get(following) ?? 0, parent.trail.length, false);
        } else {
          placeChrome(indexes, plan.afterStart, plan.afterTrail.length, false);
        }
      };
      if (groups.leading.length > 0) {
        const band = groups.bands[0]?.band ?? spanStart;
        const parent = plan.before.get(band) ?? { trail: [], lead: [] };
        const leadStart = (plan.beforeStart.get(band) ?? 0) + parent.trail.length;
        placeChrome(groups.leading, leadStart, parent.lead.length, true);
      }
      for (const group of groups.bands) {
        const start = plan.bandStart.get(group.band) ?? 0;
        for (let i = 0; i < group.indexes.length; i++) {
          mapped[group.indexes[i]!] = start + i;
        }
        if (group.after.length > 0) {
          placeTrail(group.after, plan.bands[plan.bands.indexOf(group.band) + 1]);
        }
      }
      if (groups.trailing.length > 0) {
        const last = groups.bands[groups.bands.length - 1]?.band ?? spanEnd;
        placeTrail(groups.trailing, plan.bands[plan.bands.indexOf(last) + 1]);
      }
      return mapped;
    };

    for (const it of items) {
      const s = spanOf(it.de);
      const colEnd = s.colEnd ?? s.col;
      const rowEnd = s.rowEnd ?? s.row;
      const colMap = mapAxis(cols, it.block.colSlots, s.col, colEnd);
      const rowMap = mapAxis(rows, it.block.rowSlots, s.row, rowEnd);
      const leafCols = it.block.leaf;
      const leafRows = it.block.leaf;

      for (const [id, p] of Object.entries(it.block.placements)) {
        const c0 = colMap[p.col - 1] ?? 0;
        const c1 = colMap[(p.colEnd ?? p.col) - 1] ?? c0;
        const r0 = rowMap[p.row - 1] ?? 0;
        const r1 = rowMap[(p.rowEnd ?? p.row) - 1] ?? r0;
        placements[id] = {
          col: c0 + 1,
          row: r0 + 1,
          ...(c1 > c0 ? { colEnd: c1 + 1 } : {}),
          ...(r1 > r0 ? { rowEnd: r1 + 1 } : {}),
        };
      }

      const self = placements[it.de.getID()];
      if (self && (leafCols || leafRows)) {
        if (leafCols) {
          const from = cols.bandStart.get(s.col) ?? 0;
          const to = cols.bandEnd.get(colEnd) ?? from + 1;
          self.col = from + 1;
          if (to - from > 1) self.colEnd = to;
          else delete self.colEnd;
        }
        if (leafRows) {
          const from = rows.bandStart.get(s.row) ?? 0;
          const to = rows.bandEnd.get(rowEnd) ?? from + 1;
          self.row = from + 1;
          if (to - from > 1) self.rowEnd = to;
          else delete self.rowEnd;
        }
      }

      if (leafCols) {
        const from = cols.bandStart.get(s.col) ?? 0;
        const to = cols.bandEnd.get(colEnd) ?? from + 1;
        if (to - from > 1) {
          colSpans.push({ from, to, need: it.block.colSizes[0] ?? 0 });
        } else {
          colSizes[from] = Math.max(colSizes[from] ?? 0, it.block.colSizes[0] ?? 0);
        }
      } else {
        for (let i = 0; i < it.block.colSizes.length; i++) {
          const at = colMap[i] ?? 0;
          colSizes[at] = Math.max(colSizes[at] ?? 0, it.block.colSizes[i] ?? 0);
        }
      }
      if (leafRows) {
        const from = rows.bandStart.get(s.row) ?? 0;
        const to = rows.bandEnd.get(rowEnd) ?? from + 1;
        if (to - from > 1) {
          rowSpans.push({ from, to, need: it.block.rowSizes[0] ?? 0 });
        } else {
          rowSizes[from] = Math.max(rowSizes[from] ?? 0, it.block.rowSizes[0] ?? 0);
        }
      } else {
        for (let i = 0; i < it.block.rowSizes.length; i++) {
          const at = rowMap[i] ?? 0;
          rowSizes[at] = Math.max(rowSizes[at] ?? 0, it.block.rowSizes[i] ?? 0);
        }
      }
    }

    fillEmptyTracks(colSizes);
    fillEmptyTracks(rowSizes);
    for (const span of colSpans) growTrackRange(colSizes, span.from, span.to, span.need);
    for (const span of rowSpans) growTrackRange(rowSizes, span.from, span.to, span.need);

    const colSlots = cols.slots.map((slot, i) => ({ band: slot.band, size: colSizes[i] ?? slot.size }));
    const rowSlots = rows.slots.map((slot, i) => ({ band: slot.band, size: rowSizes[i] ?? slot.size }));
    return {
      cols: colSlots.length,
      rows: rowSlots.length,
      colSizes,
      rowSizes,
      placements,
      colSlots,
      rowSlots,
      leaf: false,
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
