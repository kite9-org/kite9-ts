import type { LayoutData } from "@kite9/model";
import { expect } from "@playwright/test";

export type CompassDir = "up" | "down" | "left" | "right";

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
  links: readonly (readonly [from: string, to: string, direction: CompassDir])[],
): void {
  for (const [from, to, direction] of links) {
    const a = placementBounds(layout, from);
    const b = placementBounds(layout, to);
    if (direction === "right") {
      expect(a.right, `${from} must be left of ${to}`).toBeLessThan(b.left);
      expect(Math.max(a.top, b.top), `${from} and ${to} must share a row`).toBeLessThanOrEqual(
        Math.min(a.bottom, b.bottom),
      );
    } else if (direction === "left") {
      expect(b.right, `${from} must be right of ${to}`).toBeLessThan(a.left);
      expect(Math.max(a.top, b.top), `${from} and ${to} must share a row`).toBeLessThanOrEqual(
        Math.min(a.bottom, b.bottom),
      );
    } else if (direction === "down") {
      expect(a.bottom, `${from} must be above ${to}`).toBeLessThan(b.top);
      expect(Math.max(a.left, b.left), `${from} and ${to} must share a column`).toBeLessThanOrEqual(
        Math.min(a.right, b.right),
      );
    } else {
      expect(b.bottom, `${from} must be below ${to}`).toBeLessThan(a.top);
      expect(Math.max(a.left, b.left), `${from} and ${to} must share a column`).toBeLessThanOrEqual(
        Math.min(a.right, b.right),
      );
    }
  }
}

/** Require ids in order along one projection (no overlap on that axis). */
export function expectOrderAlong(
  layout: LayoutData,
  ids: readonly string[],
  along: "horizontal" | "vertical",
): void {
  const bounds = ids.map((id) => ({ id, ...placementBounds(layout, id) }));
  for (let i = 1; i < bounds.length; i++) {
    const before = bounds[i - 1]!;
    const after = bounds[i]!;
    if (along === "horizontal") {
      expect(before.right, `${before.id} left of ${after.id}`).toBeLessThanOrEqual(after.left);
    } else {
      expect(before.bottom, `${before.id} above ${after.id}`).toBeLessThanOrEqual(after.top);
    }
  }
}
