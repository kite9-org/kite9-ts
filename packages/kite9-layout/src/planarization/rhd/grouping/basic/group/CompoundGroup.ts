import type { Layout } from "@kite9/model";
import type { LinkDetail } from "../../../links/LinkManager.js";
import type { Group } from "./Group.js";

/** When a compound group's layout was decided (Kotlin LayoutSetPoint). */
export enum LayoutSetPoint {
  /** Immutable polarity or null non-layout — do not overwrite. */
  FIXED_ON_CREATION = "FIXED_ON_CREATION",
  /** H/V axis only; compass polarity chosen later in placement. */
  AXIS_FORCED = "AXIS_FORCED",
  PLACEMENT_APPROACH = "PLACEMENT_APPROACH",
}

export interface CompoundGroup extends Group {
  readonly kind: "compound";

  readonly a: Group;
  readonly b: Group;

  readonly internalLinkA: LinkDetail | null;

  readonly internalLinkB: LinkDetail | null;

  /**
   * Sets layout, set-point, and {@link aligned} together.
   * `aligned` is true when layout was established in grouping (directed link
   * or container axis); those compounds can create layers.
   */
  setLayout(l: Layout | null, t: LayoutSetPoint, aligned: boolean): void;

  /** When the layout was set. */
  getLayoutSetPoint(): LayoutSetPoint | null;

  /**
   * True when layout was established in grouping (directed link or container
   * axis). Free compounds stay `false` with `layout == null`.
   */
  readonly aligned: boolean;
}
