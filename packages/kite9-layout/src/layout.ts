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
  PositionRoutableHandler2D,
  Util,
  isCompoundGroup,
  type ContradictionHandler,
  type Group,
  type GroupResult,
} from "./planarization/index.js";
import { rhdToLayoutData } from "./rhd-to-layout-data.js";

export type LayoutResult = {
  grouping: GroupResult;
  routable: PositionRoutableHandler2D;
  contradictions: ContradictionHandler;
};

function ensureLogFactory(): void {
  if (Kite9LogFactory.factory) return;
  Kite9LogFactory.factory = () => new NullKite9Log();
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
  outputGroupInfo(
    groups[0]!,
    1,
    routable,
    kite9Log({ prefix: "NGA ", isLoggingEnabled: true }),
  );

  return { grouping, routable, contradictions: ch };
}

/** Indented compound-group tree, written after placement. */
function outputGroupInfo(
  g: Group,
  spc: number,
  rr: PositionRoutableHandler2D,
  log: Kite9Log,
): void {
  const indent = " ".repeat(spc);
  if (isCompoundGroup(g)) {
    const h = g.axis.isHorizontal ? "h" : " ";
    const v = g.axis.isVertical ? "v" : " ";
    const lr = g.axis.isLayoutRequired ? "LR " : " ";
    log.send(
      `${indent}${g.groupNumber} ${g.axis}   ${rr.getPlacedPosition(g)}  ${g.layout} ${h} ${v} ${lr}${g.a.groupNumber} ${g.b.groupNumber}`,
    );
    outputGroupInfo(g.a, spc + 1, rr, log);
    outputGroupInfo(g.b, spc + 1, rr, log);
    return;
  }
  log.send(`${indent}${g.groupNumber} ${g.toString()} l=${g.linkManager.linkCount}`);
}

/**
 * RHD placement → position {@link LayoutData} (no pixel sizes, no `routes`).
 * Sizing is `@kite9/templating`; routing is `@kite9/routes`.
 */
export const layout: Layout = (diagram: Diagram): LayoutData => {
  return rhdToLayoutData(layoutRhd(diagram));
};
