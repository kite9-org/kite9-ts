/** Content-cell H/V traversability from placement borders + getTraversalRule. */

import { BorderTraversal, Direction } from "@kite9/css";
import type {
  Diagram,
  DiagramElement,
  LayoutData,
  LayoutPlacement,
  Rectangular,
  RectangularConnectedLayoutPlacement,
} from "@kite9/model";

export type TraversalTables = {
  /** contentRows × contentCols; `[row-1][col-1]` for content cell (col, row). */
  horizontal: boolean[][];
  /** contentRows × contentCols; `[row-1][col-1]` for content cell (col, row). */
  vertical: boolean[][];
};

function isRect(
  p: LayoutPlacement,
): p is RectangularConnectedLayoutPlacement {
  return "col" in p && "row" in p;
}

function isRectangular(de: DiagramElement): de is Rectangular {
  return typeof (de as Partial<Rectangular>).getContents === "function";
}

/** Walk the diagram and index rectangulars by id. */
export function indexRectangulars(diagram: Diagram): Map<string, Rectangular> {
  const out = new Map<string, Rectangular>();
  const walk = (el: DiagramElement) => {
    if (isRectangular(el)) {
      out.set(el.getID(), el);
      for (const c of el.getContents()) walk(c);
    }
  };
  walk(diagram);
  return out;
}

function makeGrid(rows: number, cols: number, fill: boolean): boolean[][] {
  return Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => fill),
  );
}

/**
 * Whether a route may cross a rectangular’s perimeter on `edge`.
 * Evaluated at perimeter intersections (not only via cell-clearing tables).
 *
 * - `PREVENT` — never
 * - `ALWAYS` — yes
 * - `LEAVING` — only when travelling outward
 */
export function canCrossAtPerimeter(
  rule: BorderTraversal,
  travelingOutward: boolean,
): boolean {
  if (rule === BorderTraversal.PREVENT) return false;
  if (rule === BorderTraversal.ALWAYS) return true;
  return travelingOutward;
}

/**
 * Build H/V traversal tables over content cells.
 * Empty cells start traversable. A `PREVENT` border clears that axis for
 * **every** content cell in the rectangular’s span (solid body — including
 * multi-cell interiors), not only the outer border strip.
 */
export function buildTraversalTables(
  diagram: Diagram,
  layout: LayoutData,
): TraversalTables {
  const { contentCols, contentRows } = layout.grid;
  const horizontal = makeGrid(contentRows, contentCols, true);
  const vertical = makeGrid(contentRows, contentCols, true);
  const byId = indexRectangulars(diagram);

  for (const p of layout.placements) {
    if (!isRect(p)) continue;
    const el = byId.get(p.id);
    if (!el) continue;

    const c0 = p.col;
    const c1 = p.colEnd ?? p.col;
    const r0 = p.row;
    const r1 = p.rowEnd ?? p.row;

    const clearHSpan = () => {
      for (let c = c0; c <= c1; c++) {
        for (let r = r0; r <= r1; r++) {
          if (horizontal[r - 1]?.[c - 1] !== undefined) {
            horizontal[r - 1]![c - 1] = false;
          }
        }
      }
    };
    const clearVSpan = () => {
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          if (vertical[r - 1]?.[c - 1] !== undefined) {
            vertical[r - 1]![c - 1] = false;
          }
        }
      }
    };

    const left = el.getTraversalRule(Direction.LEFT);
    const right = el.getTraversalRule(Direction.RIGHT);
    const up = el.getTraversalRule(Direction.UP);
    const down = el.getTraversalRule(Direction.DOWN);

    // Horizontal travel blocked if either vertical side is PREVENT.
    if (left === BorderTraversal.PREVENT || right === BorderTraversal.PREVENT) {
      clearHSpan();
    }
    // Vertical travel blocked if either horizontal side is PREVENT.
    if (up === BorderTraversal.PREVENT || down === BorderTraversal.PREVENT) {
      clearVSpan();
    }
  }

  return { horizontal, vertical };
}

/** True if content cell `(col, row)` (1-based) allows horizontal stub travel. */
export function canTraverseHorizontal(
  tables: TraversalTables,
  col: number,
  row: number,
): boolean {
  return tables.horizontal[row - 1]?.[col - 1] ?? false;
}

/** True if content cell `(col, row)` (1-based) allows vertical stub travel. */
export function canTraverseVertical(
  tables: TraversalTables,
  col: number,
  row: number,
): boolean {
  return tables.vertical[row - 1]?.[col - 1] ?? false;
}
