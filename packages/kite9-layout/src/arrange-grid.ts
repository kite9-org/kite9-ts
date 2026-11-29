/**
 * RHD-backed {@link Layout} placer — same contract as `@kite9/grid`.
 * Absolute {@link LayoutData} from RHD placement is not wired yet.
 */

import type { Diagram, LayoutData } from "@kite9/model";
import type { ElementSizer } from "@kite9/size";
import type { Layout } from "./contract.js";
import { layout } from "./layout.js";
import { LogicException } from "./logging/LogicException.js";

/**
 * Run RHD grouping + directional placement, then emit flattened {@link LayoutData}.
 * `routes` are omitted (same as `@kite9/grid`); use `@kite9/routes` after.
 */
export const arrangeGrid: Layout = (
  diagram: Diagram,
  _sizer: ElementSizer,
): LayoutData => {
  layout(diagram);
  throw new LogicException(
    "@kite9/layout arrangeGrid: RHD → LayoutData not yet implemented; use @kite9/grid for directional/CSS-grid layouts",
  );
};
