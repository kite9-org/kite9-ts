import type { Diagram, LayoutData } from "@kite9/model";
import type { ElementSizer } from "@kite9/size";

/**
 * Placer contract: diagram + leaf sizes → flattened {@link LayoutData}
 * without `routes`. Implemented by {@link layout}.
 */
export type Layout = (diagram: Diagram, sizer: ElementSizer) => LayoutData;
