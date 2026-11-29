import type { Diagram, LayoutData } from "@kite9/model";
import type { ElementSizer } from "@kite9/size";

/**
 * Shared placer contract: diagram + leaf sizes → flattened {@link LayoutData}
 * without `routes`. Implemented by `@kite9/grid` (directional / CSS-grid) and
 * this package (RHD).
 */
export type Layout = (diagram: Diagram, sizer: ElementSizer) => LayoutData;
