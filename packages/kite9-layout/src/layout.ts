/**
 * RHD planarization + naive paint {@link LayoutData}.
 * Connection routes are added later by `@kite9/routes`.
 */

import { Direction, type Diagram, type LayoutData } from "@kite9/model";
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
  isCompoundGroup,
  type ContradictionHandler,
  type Group,
  type GroupResult,
} from "./planarization/index.js";
import {
  LayerPlacementContext,
  type LayerPlacementResult,
} from "./planarization/rhd/layout/LayerPlacementContext.js";
import {
  collectAllLeaves,
  collectLinkConnectedLeafGroups,
} from "./planarization/rhd/placement/collect-link-layers.js";
import { rhdToLayoutData } from "./planarization/rhd/placement/rhd-to-layout-data.js";

export type LayoutResult = {
  grouping: GroupResult;
  placement: LayerPlacementResult;
  contradictions: ContradictionHandler;
  unorderedH: ReturnType<typeof collectLinkConnectedLeafGroups>;
  unorderedV: ReturnType<typeof collectLinkConnectedLeafGroups>;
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

  const leafGroups = collectAllLeaves(top);
  const unorderedH = collectLinkConnectedLeafGroups(leafGroups, [
    Direction.UP,
    Direction.DOWN,
  ]);
  const unorderedV = collectLinkConnectedLeafGroups(leafGroups, [
    Direction.LEFT,
    Direction.RIGHT,
  ]);
  const ctx = new LayerPlacementContext(unorderedH, unorderedV);
  const placementStrategy = new DirectionLayoutStrategy(ctx);
  placementStrategy.layout(
    grouping,
    new MostNetworkedFirstLayoutQueue(top.groupNumber),
  );
  const placement = ctx.densify(top);
  outputGroupInfo(
    top,
    1,
    placement,
    kite9Log({ prefix: "NGA ", isLoggingEnabled: true }),
  );

  return { grouping, placement, contradictions: ch, unorderedH, unorderedV };
}

/** Indented compound-group tree, written after placement. */
function outputGroupInfo(
  g: Group,
  spc: number,
  placement: LayerPlacementResult,
  log: Kite9Log,
): void {
  const indent = " ".repeat(spc);
  if (isCompoundGroup(g)) {
    const aligned = g.aligned ? "aligned" : "       ";
    const lr = g.axis.isLayoutRequired ? "LR " : " ";
    const setPoint = g.getLayoutSetPoint() ?? "null";
    log.send(
      `${indent}${g.groupNumber} ${g.axis}   ${g.layout} ${aligned} ${setPoint} ${lr}${g.a.groupNumber} ${g.b.groupNumber}`,
    );
    outputGroupInfo(g.a, spc + 1, placement, log);
    outputGroupInfo(g.b, spc + 1, placement, log);
    return;
  }
  const pos = placement.position.get(g.groupNumber);
  const cell = pos != null ? `${pos.x},${pos.y}` : "?";
  log.send(
    `${indent}${g.groupNumber} ${g.toString()} @${cell} l=${g.linkManager.linkCount}`,
  );
}

/**
 * RHD placement → position {@link LayoutData} (no pixel sizes, no `routes`).
 * Sizing is `@kite9/templating`; routing is `@kite9/routes`.
 */
export const layout: Layout = (diagram: Diagram): LayoutData => {
  return rhdToLayoutData(layoutRhd(diagram));
};
