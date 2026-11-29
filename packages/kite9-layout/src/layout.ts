/** RHD planarization entry: grouping + directional placement (no compaction). */

import type { Diagram } from "@kite9/model";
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
 * Run RHD grouping and directional placement on an already-built model diagram.
 * Absolute paint layout is `@kite9/grid` + `@kite9/routes`; measuring is `@kite9/size`.
 */
export function layout(diagram: Diagram): LayoutResult {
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
