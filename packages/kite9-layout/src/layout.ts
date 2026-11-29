/**
 * RHD planarization + naive paint {@link LayoutData}.
 * Connection routes are added later by `@kite9/routes`.
 */

import type { Diagram, LayoutData } from "@kite9/model";
import type { ElementSizer } from "@kite9/size";
import type { Layout } from "./contract.js";
import { LayoutDiagramElementFactory } from "./factory/LayoutDiagramElementFactory.js";
import { Kite9LogFactory } from "./logging/Kite9Log.js";
import { LogicException } from "./logging/LogicException.js";
import { NullKite9Log } from "./logging/NullKite9Log.js";
import {
  BasicContradictionHandler,
  DirectionLayoutStrategy,
  GeneratorBasedGroupingStrategyImpl,
  MostNetworkedFirstLayoutQueue,
  PositionRoutableHandler2D,
  Util,
  type GroupResult,
} from "./planarization/index.js";
import { rhdToLayoutData } from "./rhd-to-layout-data.js";

export type LayoutResult = {
  grouping: GroupResult;
  routable: PositionRoutableHandler2D;
};

let logFactoryReady = false;

function ensureLogFactory(): void {
  if (logFactoryReady && Kite9LogFactory.factory) return;
  Kite9LogFactory.factory = () => new NullKite9Log();
  logFactoryReady = true;
}

/**
 * Run RHD grouping and directional placement (unit-square bounds).
 * Prefer {@link layout} for paint {@link LayoutData}; this is for debug
 * (e.g. positions PNG) and conversion via {@link rhdToLayoutData}.
 */
export function layoutRhd(diagram: Diagram): LayoutResult {
  ensureLogFactory();

  const ef = new LayoutDiagramElementFactory();
  const elements = Util.countConnectedElements(diagram);
  const ch = new BasicContradictionHandler();
  const strategy = new GeneratorBasedGroupingStrategyImpl(
    diagram,
    elements,
    ch,
    ef,
  );
  strategy.buildInitialGroups();
  const grouping = strategy.group();

  const groups = [...grouping.groups()];
  if (groups.length !== 1) {
    throw new LogicException(
      `Expected a single top group, got ${groups.length}`,
    );
  }

  const routable = new PositionRoutableHandler2D();
  const placement = new DirectionLayoutStrategy(routable);
  placement.layout(
    grouping,
    new MostNetworkedFirstLayoutQueue(groups[0]!.groupNumber),
  );

  return { grouping, routable };
}

/**
 * RHD placement → flattened paint {@link LayoutData} (no `routes`).
 * Measuring is `@kite9/size`; routing is `@kite9/routes`.
 */
export const layout: Layout = (
  diagram: Diagram,
  sizer: ElementSizer,
): LayoutData => {
  return rhdToLayoutData(layoutRhd(diagram), sizer);
};
