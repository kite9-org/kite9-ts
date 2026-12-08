import type { LayoutData } from "@kite9/model";
import { expect } from "@playwright/test";

/** Inclusive bounds in the layout's content grid, before routing bends. */
export function placementBounds(layout: LayoutData, id: string) {
  const placement = layout.placements.find((p) => p.id === id && "col" in p);
  if (!placement || !("col" in placement)) {
    throw new Error(`Missing rectangular placement for ${id}`);
  }
  return {
    left: placement.col,
    right: placement.colEnd ?? placement.col,
    top: placement.row,
    bottom: placement.rowEnd ?? placement.row,
  };
}

export function expectDirectedPlacements(
  layout: LayoutData,
  links: readonly (readonly [from: string, to: string, direction: "right" | "down"])[],
): void {
  for (const [from, to, direction] of links) {
    const a = placementBounds(layout, from);
    const b = placementBounds(layout, to);
    if (direction === "right") {
      expect(a.right, `${from} must be left of ${to}`).toBeLessThan(b.left);
      expect(Math.max(a.top, b.top), `${from} and ${to} must share a row`)
        .toBeLessThanOrEqual(Math.min(a.bottom, b.bottom));
    } else {
      expect(a.bottom, `${from} must be above ${to}`).toBeLessThan(b.top);
      expect(Math.max(a.left, b.left), `${from} and ${to} must share a column`)
        .toBeLessThanOrEqual(Math.min(a.right, b.right));
    }
  }
}
