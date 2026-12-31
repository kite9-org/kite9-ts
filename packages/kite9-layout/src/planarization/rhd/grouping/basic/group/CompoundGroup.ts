import { Layout } from "@kite9/model";
import type { LinkDetail } from "../../../links/LinkManager.js";
import type { Group } from "./Group.js";

/** Why grouping assigned this compound’s layout. */
export enum LayoutPurpose {
  LAYERS = "LAYERS",
  LAYER_ORDERING = "LAYER_ORDERING",
  CONTAINER_BOUNDS = "CONTAINER_BOUNDS",
  CONTAINER_ORDERING = "CONTAINER_ORDERING",
}

/** Placement applies purposes in this order. */
export const LAYOUT_PURPOSE_ORDER: readonly LayoutPurpose[] = [
  LayoutPurpose.LAYERS,
  LayoutPurpose.LAYER_ORDERING,
  LayoutPurpose.CONTAINER_BOUNDS,
  LayoutPurpose.CONTAINER_ORDERING,
];

export function isDirectedPolarity(layout: Layout | null): boolean {
  return (
    layout === Layout.UP ||
    layout === Layout.DOWN ||
    layout === Layout.LEFT ||
    layout === Layout.RIGHT
  );
}

export function isAxisOnlyLayout(layout: Layout | null): boolean {
  return layout === Layout.HORIZONTAL || layout === Layout.VERTICAL;
}

/** LAYERS rows leave the cycle column blank; later purposes record it. */
export function recordsInducesCycle(
  purpose: LayoutPurpose | string | null | undefined,
): boolean {
  return purpose != null && purpose !== LayoutPurpose.LAYERS;
}

/** Container membership and sibling-overlap checks start at CONTAINER_BOUNDS. */
export function recordsContainerCheck(
  purpose: LayoutPurpose | string | null | undefined,
): boolean {
  return (
    purpose === LayoutPurpose.CONTAINER_BOUNDS ||
    purpose === LayoutPurpose.CONTAINER_ORDERING
  );
}

/** `LAYERS` purpose means this compound fuses into one diagram layer. */
export function fusesLayers(g: CompoundGroup): boolean {
  return g.getLayoutPurpose() === LayoutPurpose.LAYERS;
}

export interface CompoundGroup extends Group {
  readonly kind: "compound";

  readonly a: Group;
  readonly b: Group;

  readonly internalLinkA: LinkDetail | null;

  readonly internalLinkB: LinkDetail | null;

  /**
   * Merge-option priority that created this compound (`null` when built without
   * a merge option, e.g. final undirected collapse). Decade ladder (0/10/…/100)
   * plus container ±0/1/2; 1000 = illegal last-resort.
   */
  readonly mergePriority: number | null;

  /**
   * Sets layout and purpose together. Purpose is sticky once grouping writes
   * it. Compass polarity from grouping stays closed; axis-only or still-open
   * layouts may be filled later by placement.
   */
  setLayout(l: Layout | null, purpose: LayoutPurpose | null): void;

  /** Purpose assigned by grouping, or null for axis-combine non-layout. */
  getLayoutPurpose(): LayoutPurpose | null;

  /** True when grouping wrote a closed directed polarity or axis-combine null. */
  isLayoutClosed(): boolean;

  /**
   * Axis-only H/V from grouping, or directed polarity grouping already chose.
   * Placement uses all side layers for these, subject to the apply gates.
   */
  forcesAllSides(): boolean;

  /**
   * Purpose used for placement order. Residual compounds with no grouping
   * purpose count as {@link LayoutPurpose.CONTAINER_ORDERING}. Closed
   * axis-combine stays null and is skipped.
   */
  effectivePurpose(): LayoutPurpose | null;
}
