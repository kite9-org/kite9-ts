import type { Diagram, LayoutData } from "@kite9/model";

/**
 * Placer contract: diagram → position {@link LayoutData} (no pixel sizes,
 * no `routes`). Implemented by {@link layout}.
 */
export type Layout = (diagram: Diagram) => LayoutData;
