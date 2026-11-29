/**
 * Build a dense cell matrix for a CSS-grid container from children's
 * `grid-column` / `grid-row` positions (`getContainerPosition`).
 */

import {
  DiagramElementType,
  Dimension,
  gridContainerPosition,
  type ConnectedRectangular,
  type DiagramElement,
  type GridContainerPosition,
  type IntegerRange,
  type Rectangular,
} from "@kite9/model";
import type { DiagramElementFactory } from "../../common/elements/factory/DiagramElementFactory.js";
import { BasicIntegerRange } from "../../common/range/BasicIntegerRange.js";
import { notSet } from "../../common/range/IntegerRange.js";

type Cells = Map<number, Map<number, DiagramElement>>;

function sorted(s: Iterable<number>): number[] {
  return [...s].sort((a, b) => a - b);
}

function isConnectedRectangular(de: DiagramElement): boolean {
  return de.getType() === DiagramElementType.CONNECTED_RECTANGULAR;
}

export function getYOccupies(diagramElement: Rectangular): IntegerRange {
  return (diagramElement.getContainerPosition(Dimension.V) as GridContainerPosition).r;
}

export function getXOccupies(diagramElement: Rectangular): IntegerRange {
  return (diagramElement.getContainerPosition(Dimension.H) as GridContainerPosition).r;
}

function ensureGrid(
  out: Cells,
  xpos: IntegerRange,
  ypos: IntegerRange,
  inn: DiagramElement | null,
  xOrdinals: Set<number>,
  yOrdinals: Set<number>,
): DiagramElement | null {
  for (let x = xpos.from; x <= xpos.to; x++) xOrdinals.add(x);
  for (let y = ypos.from; y <= ypos.to; y++) yOrdinals.add(y);

  let filled: DiagramElement | null = null;
  for (let x = xpos.from; x <= xpos.to; x++) {
    for (let y = ypos.from; y <= ypos.to; y++) {
      filled = filled ?? out.get(y)?.get(x) ?? null;
    }
  }
  if (filled !== null) {
    return filled;
  }
  if (inn === null) {
    return null;
  }
  for (let x = xpos.from; x <= xpos.to; x++) {
    for (let y = ypos.from; y <= ypos.to; y++) {
      let row = out.get(y);
      if (!row) {
        row = new Map();
        out.set(y, row);
      }
      row.set(x, inn);
    }
  }
  return inn;
}

function sameLine(
  a: ReadonlyArray<DiagramElement | undefined>,
  b: ReadonlyArray<DiagramElement | undefined>,
): boolean {
  if (a.length !== b.length) return false;
  return a.every((v, i) => v === b[i]);
}

function padOrdinal(ordinals: Set<number>, s: number): void {
  let max = ordinals.size === 0 ? 0 : Math.max(...ordinals);
  while (ordinals.size < s) {
    max = max + 1;
    ordinals.add(max);
  }
}

function removeDuplicatesAndEmptyRows(
  out: Cells,
  height: number,
  yOrdinals: Set<number>,
  xOrdinals: Set<number>,
): number {
  let last: (DiagramElement | undefined)[] | null = null;
  for (const y of [...yOrdinals]) {
    const line = [...xOrdinals].map((x) => out.get(y)?.get(x));
    if (last !== null && sameLine(last, line)) {
      yOrdinals.delete(y);
      height--;
    } else if (line.every((e) => e === undefined)) {
      yOrdinals.delete(y);
      height--;
    }
    last = line;
  }
  return height;
}

function removeDuplicatesAndEmptyCols(
  out: Cells,
  width: number,
  yOrdinals: Set<number>,
  xOrdinals: Set<number>,
): number {
  let last: (DiagramElement | undefined)[] | null = null;
  for (const x of [...xOrdinals]) {
    const line = [...yOrdinals].map((y) => out.get(y)?.get(x));
    const remove =
      (last !== null && sameLine(last, line)) ||
      line.every((e) => e === undefined);
    if (remove) {
      xOrdinals.delete(x);
      width--;
    }
    last = line;
  }
  return width;
}

function fillInTheBlanks(
  contents: Cells,
  ord: Rectangular,
  xs: number[],
  ys: number[],
  factory: DiagramElementFactory<unknown>,
): void {
  for (const y of ys) {
    for (const x of xs) {
      let xMap = contents.get(y);
      if (!xMap) {
        xMap = new Map();
        contents.set(y, xMap);
      }

      if (!xMap.has(x)) {
        const toPlace = factory.createTemporaryConnected(
          ord as ConnectedRectangular,
          `${x}-${y}`,
        );
        toPlace.setContainerPosition(
          gridContainerPosition(x, x),
          gridContainerPosition(y, y),
        );
        ord.addTemporaryContent(toPlace);
        xMap.set(x, toPlace);
      }
    }
  }
}

/**
 * Dense `[row][col]` matrix of connected rectangulars for a CSS-grid
 * container. Empty cells get temporary connected fillers.
 */
export function gridContentsFromPositions(
  gridContainer: Rectangular,
  factory: DiagramElementFactory<unknown>,
): DiagramElement[][] {
  const overlaps: DiagramElement[] = [];
  const out: Cells = new Map();
  const xOrdinals = new Set<number>();
  const yOrdinals = new Set<number>();

  for (const diagramElement of gridContainer.getContents()) {
    if (!isConnectedRectangular(diagramElement)) continue;
    const xpos = getXOccupies(diagramElement as Rectangular);
    const ypos = getYOccupies(diagramElement as Rectangular);
    if (
      !notSet(xpos) &&
      !notSet(ypos) &&
      ensureGrid(out, xpos, ypos, null, xOrdinals, yOrdinals) === null
    ) {
      ensureGrid(out, xpos, ypos, diagramElement, xOrdinals, yOrdinals);
    } else {
      overlaps.push(diagramElement);
    }
  }

  let cell = 0;
  if (overlaps.length > 0) {
    padOrdinal(xOrdinals, Math.max(1, gridContainer.getGridColumns()));
    padOrdinal(yOrdinals, Math.max(1, gridContainer.getGridRows()));
  }
  let xSize = xOrdinals.size;
  let ySize = yOrdinals.size;
  while (overlaps.length > 0) {
    const row = Math.floor(cell / Math.max(1, xSize));
    const col = cell % Math.max(1, xSize);
    const yOrder = sorted(yOrdinals);
    const xOrder = sorted(xOrdinals);
    if (row >= yOrder.length) {
      ySize++;
      const max = yOrder.length === 0 ? 0 : yOrder.reduce((a, b) => Math.max(a, b));
      yOrder.push(max + 1);
      yOrdinals.add(max + 1);
    }
    const co = xOrder[col] ?? cell;
    const ro = yOrder[row]!;
    if (xOrder[col] === undefined) {
      xOrdinals.add(co);
    }
    const xpos = new BasicIntegerRange(co, co);
    const ypos = new BasicIntegerRange(ro, ro);
    const d = ensureGrid(out, xpos, ypos, null, xOrdinals, yOrdinals);
    if (d === null) {
      const next = overlaps.shift();
      if (next !== undefined) {
        ensureGrid(out, xpos, ypos, next, xOrdinals, yOrdinals);
      }
    }
    cell++;
  }

  ySize = removeDuplicatesAndEmptyRows(out, ySize, yOrdinals, xOrdinals);
  xSize = removeDuplicatesAndEmptyCols(out, xSize, yOrdinals, xOrdinals);
  void ySize;
  void xSize;

  const yOrder = sorted(yOrdinals);
  const xOrder = sorted(xOrdinals);
  fillInTheBlanks(out, gridContainer, xOrder, yOrder, factory);

  return yOrder.map((y) => xOrder.map((x) => out.get(y)!.get(x)!));
}
