/**
 * RHD planarization + naive paint {@link LayoutData}.
 * Connection routes are added later by `@kite9/routes`.
 */

import type { Diagram, LayoutData } from "@kite9/model";
import type { Layout } from "./contract.js";
import { LayoutDiagramElementFactory } from "./factory/LayoutDiagramElementFactory.js";
import { Kite9LogFactory, kite9Log, type Kite9Log } from "./logging/Kite9Log.js";
import { LogicException } from "./logging/LogicException.js";
import { NullKite9Log } from "./logging/NullKite9Log.js";
import {
  BasicContradictionHandler,
  DirectionLayoutStrategy,
  GeneratorBasedGroupingStrategyImpl,
  MostNetworkedFirstLayoutQueue,
  Util,
  type ContradictionHandler,
  type GroupResult,
} from "./planarization/index.js";
import {
  LayerPlacementContext,
  type LayerPlacementResult,
} from "./planarization/rhd/layout/LayerPlacementContext.js";
import {
  applyConsumedConstraints,
  createLayers,
  type CreateLayersResult,
} from "./planarization/rhd/layout/collect-link-layers.js";
import { formatGroupTree } from "./planarization/rhd/layout/format-group-tree.js";
import { rhdToLayoutData } from "./planarization/rhd/layout/rhd-to-layout-data.js";

export type LayoutResult = {
  grouping: GroupResult;
  placement: LayerPlacementResult;
  contradictions: ContradictionHandler;
  unorderedH: CreateLayersResult["unorderedH"];
  unorderedV: CreateLayersResult["unorderedV"];
  /** NGA tree after grouping, before polarity placement. */
  layoutBeforeLog: string;
  /** NGA tree after polarity placement / densify. */
  layoutResultLog: string;
};

function ensureLogFactory(): void {
  if (Kite9LogFactory.factory) return;
  Kite9LogFactory.factory = () => new NullKite9Log();
}

/**
 * Run RHD grouping and layer-constraint placement.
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
  const top = groups[0]!;

  const { unorderedH, unorderedV, consumed } = createLayers(top);
  const ngaLog = kite9Log({ prefix: "NGA ", isLoggingEnabled: true });
  const layoutBeforeLog = formatGroupTree(top);
  emitGroupTreeLog(ngaLog, "before placement", layoutBeforeLog);

  const ctx = new LayerPlacementContext(unorderedH, unorderedV);
  applyConsumedConstraints(ctx, consumed);
  const placementStrategy = new DirectionLayoutStrategy(ctx, consumed);
  placementStrategy.layout(
    grouping,
    new MostNetworkedFirstLayoutQueue(top.groupNumber),
  );
  const placement = ctx.densify(top);
  const layoutResultLog = formatGroupTree(top, placement.position);
  emitGroupTreeLog(ngaLog, "after placement", layoutResultLog);

  return {
    grouping,
    placement,
    contradictions: ch,
    unorderedH,
    unorderedV,
    layoutBeforeLog,
    layoutResultLog,
  };
}

function emitGroupTreeLog(log: Kite9Log, label: string, tree: string): void {
  log.send(`--- ${label} ---`);
  if (!tree) return;
  for (const line of tree.split("\n")) {
    log.send(line);
  }
}

/**
 * RHD placement → position {@link LayoutData} (no pixel sizes, no `routes`).
 * Sizing is `@kite9/templating`; routing is `@kite9/routes`.
 */
export const layout: Layout = (diagram: Diagram): LayoutData => {
  return rhdToLayoutData(layoutRhd(diagram));
};
