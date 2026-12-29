import {
  Direction,
  Layout,
  reverseDirection,
  type Rectangular,
} from "@kite9/model";
import { LogicException } from "../../../../../logging/LogicException.js";
import { GroupPhase } from "../../../GroupPhase.js";
import {
  LayoutSetPoint,
  type CompoundGroup,
} from "../../basic/group/CompoundGroup.js";
import {
  canAdjacentSides,
  canOppositeSides,
  isCompassDirection,
  mergeOrientations,
  orientationFor,
  withOrientation,
} from "../../basic/group/container-orientation.js";
import {
  isCompoundGroup,
  type ContainerOrientation,
  type Group,
} from "../../basic/group/Group.js";
import { DirectedGroupAxis } from "../group/DirectedGroupAxis.js";
import type { DirectedMergeOption } from "../merge/DirectedMergeOption.js";
import type { DirectedMergeState } from "../merge/DirectedMergeState.js";
import { MergePlane } from "../merge/MergePlane.js";
import {
  AXIS_COMBINE,
  AXIS_MULTI_NEIGHBOUR,
  AXIS_SINGLE_NEIGHBOUR,
  CONTAINER_CONTENTS,
  CONTAINER_SAME_SIDE,
  CONTAINER_SIDES,
  CONTAINER_UNDIRECTED,
  ILLEGAL_PRIORITY,
  PERP_LINKED,
} from "../merge/priorities.js";
import { axisDirectedAcceptsLink } from "../rules/predicates.js";

type Stage2Layout = {
  layout: Layout;
  setPoint: LayoutSetPoint;
  clearFacing: boolean;
};

type SidePair = {
  container: Rectangular;
  oa: ContainerOrientation;
  ob: ContainerOrientation;
};

/** Leaf, or compound already marked aligned — can participate in a single layer. */
function isLayerCapable(g: Group): boolean {
  return !isCompoundGroup(g) || g.aligned;
}

function isSingleDirectedLeaver(o: ContainerOrientation): boolean {
  return isCompassDirection(o.direction) && o.count === 1 && o.total === 1;
}

/**
 * `aligned=true` only when both children are layer-capable, and any provided
 * orientations are single-leaf buckets (1/1, not mixed/body).
 */
export function canSetAligned(
  a: Group,
  b: Group,
  oa?: ContainerOrientation,
  ob?: ContainerOrientation,
): boolean {
  if (!isLayerCapable(a) || !isLayerCapable(b)) return false;
  if (
    oa != null &&
    (oa.direction === "mixed" || oa.direction === "body" || oa.count !== 1 || oa.total !== 1)
  ) {
    return false;
  }
  if (
    ob != null &&
    (ob.direction === "mixed" || ob.direction === "body" || ob.count !== 1 || ob.total !== 1)
  ) {
    return false;
  }
  return true;
}

/**
 * Stage-3 sides join stays one layer when the two opposite container sides
 * each have a single directed leaver and both children are layer-capable.
 */
export function singleLeaverSidesAligned(
  a: Group,
  b: Group,
  containers: readonly Rectangular[],
): boolean {
  if (!isLayerCapable(a) || !isLayerCapable(b)) return false;
  let sawOppositeSides = false;
  for (const container of containers) {
    const oa = orientationFor(a, container);
    const ob = orientationFor(b, container);
    if (oa == null || ob == null) continue;
    if (!canOppositeSides(oa.direction, ob.direction)) continue;
    if (!isSingleDirectedLeaver(oa) || !isSingleDirectedLeaver(ob)) return false;
    if (!canSetAligned(a, b, oa, ob)) return false;
    sawOppositeSides = true;
  }
  return sawOppositeSides;
}

/** Reduce directed polarity to an axis so placement can choose L/R or U/D. */
export function toAxisLayout(layout: Layout): Layout {
  switch (layout) {
    case Layout.LEFT:
    case Layout.RIGHT:
    case Layout.HORIZONTAL:
      return Layout.HORIZONTAL;
    case Layout.UP:
    case Layout.DOWN:
    case Layout.VERTICAL:
      return Layout.VERTICAL;
    default:
      return layout;
  }
}

function isCompassLayout(l: Layout): boolean {
  return (
    l === Layout.LEFT ||
    l === Layout.RIGHT ||
    l === Layout.UP ||
    l === Layout.DOWN
  );
}

function layoutsDisagree(a: Layout, b: Layout): boolean {
  if (a === b) return false;
  if (isCompassLayout(a) && isCompassLayout(b)) {
    const da = GroupPhase.getDirectionForLayout(a);
    const db = GroupPhase.getDirectionForLayout(b);
    return reverseDirection(da) === db;
  }
  if (isCompassLayout(a) && (b === Layout.HORIZONTAL || b === Layout.VERTICAL)) {
    return toAxisLayout(a) !== b;
  }
  if (isCompassLayout(b) && (a === Layout.HORIZONTAL || a === Layout.VERTICAL)) {
    return toAxisLayout(b) !== a;
  }
  return (
    (a === Layout.HORIZONTAL && b === Layout.VERTICAL) ||
    (a === Layout.VERTICAL && b === Layout.HORIZONTAL)
  );
}

function clearFacing(out: CompoundGroup, container: Rectangular): void {
  out.containerOrientations = out.containerOrientations.map((o) =>
    o.container === container ? withOrientation(o, { direction: null, order: null }) : o,
  );
}

function oppositeAxisLayout(plane: MergePlane): Layout {
  if (plane === MergePlane.X_FIRST_MERGE) return Layout.VERTICAL;
  return Layout.HORIZONTAL;
}

function residualContentsLayout(container: Rectangular, plane: MergePlane): Stage2Layout {
  return (
    layoutFromContainer(container) ?? {
      layout: oppositeAxisLayout(plane),
      setPoint: LayoutSetPoint.AXIS_FORCED,
      clearFacing: false,
    }
  );
}

function layoutFromContainer(container: Rectangular): Stage2Layout | null {
  const layout = container.getLayout();
  if (layout == null) return null;
  if (
    layout === Layout.LEFT ||
    layout === Layout.RIGHT ||
    layout === Layout.UP ||
    layout === Layout.DOWN
  ) {
    return { layout, setPoint: LayoutSetPoint.FIXED_ON_CREATION, clearFacing: false };
  }
  if (layout === Layout.HORIZONTAL || layout === Layout.VERTICAL) {
    return { layout, setPoint: LayoutSetPoint.AXIS_FORCED, clearFacing: false };
  }
  return null;
}

function sideTowardPort(port: Direction, portOnB: boolean): Stage2Layout | null {
  const dir = portOnB ? port : reverseDirection(port);
  const layout = GroupPhase.getLayoutForDirection(dir);
  if (layout == null) return null;
  return { layout, setPoint: LayoutSetPoint.FIXED_ON_CREATION, clearFacing: true };
}

function sidePair(out: CompoundGroup, container: Rectangular): SidePair | null {
  const oa = orientationFor(out.a, container);
  const ob = orientationFor(out.b, container);
  if (oa == null || ob == null) return null;
  return { container, oa, ob };
}

/** Same compass side stacks on the axis perpendicular to that side. */
function sameSideStackLayout(pair: SidePair, kind: number): Stage2Layout | null {
  const sa = pair.oa.direction;
  const sb = pair.ob.direction;
  if (kind !== CONTAINER_SAME_SIDE && !(isCompassDirection(sa) && sa === sb)) {
    return null;
  }
  if (!isCompassDirection(sa)) return null;
  const layout =
    sa === Direction.LEFT || sa === Direction.RIGHT
      ? Layout.VERTICAL
      : Layout.HORIZONTAL;
  return { layout, setPoint: LayoutSetPoint.AXIS_FORCED, clearFacing: false };
}

/** Cross-axis directed link keeps the link polarity. */
function crossAxisDirectedLinkLayout(
  out: CompoundGroup,
  kind: number,
): Stage2Layout | null {
  const link = out.a.getLink(out.b);
  if (kind !== PERP_LINKED && !(link != null && kind >= ILLEGAL_PRIORITY)) {
    return null;
  }
  if (link?.direction == null) return null;
  const layout = GroupPhase.getLayoutForDirection(link.direction);
  if (layout == null) return null;
  return { layout, setPoint: LayoutSetPoint.FIXED_ON_CREATION, clearFacing: false };
}

/** Undirected link takes the axis opposite the merge plane. */
function undirectedLinkLayout(
  out: CompoundGroup,
  plane: MergePlane,
  kind: number,
): Stage2Layout | null {
  const link = out.a.getLink(out.b);
  if (kind !== CONTAINER_UNDIRECTED && !(link != null && kind >= ILLEGAL_PRIORITY)) {
    return null;
  }
  if (link == null || link.direction != null) return null;
  return {
    layout: oppositeAxisLayout(plane),
    setPoint: LayoutSetPoint.AXIS_FORCED,
    clearFacing: false,
  };
}

/** Ordered body follows the container layout. */
function orderedBodyLayout(
  pair: SidePair,
  plane: MergePlane,
  kind: number,
): Stage2Layout | null {
  const sa = pair.oa.direction;
  if (kind !== CONTAINER_CONTENTS && sa !== "body" && sa != null && sa !== "mixed") {
    return null;
  }
  if (sa !== "body" || pair.ob.direction !== "body") return null;
  return residualContentsLayout(pair.container, plane);
}

/** Undirected contents use the container layout, else the opposite plane axis. */
function undirectedContentsLayout(
  pair: SidePair,
  plane: MergePlane,
  kind: number,
): Stage2Layout | null {
  const sa = pair.oa.direction;
  const sb = pair.ob.direction;
  if (kind !== CONTAINER_CONTENTS && sa !== "body" && sa != null && sa !== "mixed") {
    return null;
  }
  if (!((sa == null && sb == null) || sa === "mixed" || sb === "mixed")) return null;
  return residualContentsLayout(pair.container, plane);
}

/** Opposite sides place A toward B along B's side. */
function oppositeSidesLayout(pair: SidePair): Stage2Layout | null {
  const sa = pair.oa.direction;
  const sb = pair.ob.direction;
  if (!canOppositeSides(sa, sb) || !isCompassDirection(sb)) return null;
  return sideTowardPort(sb, true);
}

/** Adjacent L-shape follows the plane-relevant side. */
function adjacentSidesLayout(pair: SidePair, plane: MergePlane): Stage2Layout | null {
  const sa = pair.oa.direction;
  const sb = pair.ob.direction;
  if (!canAdjacentSides(sa, sb) || !isCompassDirection(sa) || !isCompassDirection(sb)) {
    return null;
  }
  let relevant: Direction | null = null;
  let onB = false;
  if (plane === MergePlane.Y_FIRST_MERGE || plane === MergePlane.UNDIRECTED) {
    if (sa === Direction.UP || sa === Direction.DOWN) relevant = sa;
    else if (sb === Direction.UP || sb === Direction.DOWN) {
      relevant = sb;
      onB = true;
    }
  }
  if (plane === MergePlane.X_FIRST_MERGE || plane === MergePlane.UNDIRECTED) {
    if (relevant == null) {
      if (sa === Direction.LEFT || sa === Direction.RIGHT) relevant = sa;
      else if (sb === Direction.LEFT || sb === Direction.RIGHT) {
        relevant = sb;
        onB = true;
      }
    }
  }
  if (relevant == null) return null;
  return sideTowardPort(relevant, onB);
}

/** Side against body, null, or mixed remainder follows the compass port. */
function sideTowardRemainderLayout(pair: SidePair): Stage2Layout | null {
  const sa = pair.oa.direction;
  const sb = pair.ob.direction;
  if (isCompassDirection(sb) && !isCompassDirection(sa)) {
    return sideTowardPort(sb, true);
  }
  if (isCompassDirection(sa) && !isCompassDirection(sb)) {
    return sideTowardPort(sa, false);
  }
  return null;
}

/** Mixed remainder with no remaining compass side uses the contents layout. */
function mixedRemainderLayout(pair: SidePair, plane: MergePlane): Stage2Layout | null {
  if (pair.oa.direction !== "mixed" || pair.ob.direction !== "mixed") return null;
  return residualContentsLayout(pair.container, plane);
}

function stage2ForContainer(
  out: CompoundGroup,
  plane: MergePlane,
  container: Rectangular,
  kind: number,
): Stage2Layout | null {
  const pair = sidePair(out, container);
  if (pair == null) return null;
  return (
    sameSideStackLayout(pair, kind) ??
    crossAxisDirectedLinkLayout(out, kind) ??
    undirectedLinkLayout(out, plane, kind) ??
    orderedBodyLayout(pair, plane, kind) ??
    undirectedContentsLayout(pair, plane, kind) ??
    oppositeSidesLayout(pair) ??
    adjacentSidesLayout(pair, plane) ??
    sideTowardRemainderLayout(pair) ??
    mixedRemainderLayout(pair, plane)
  );
}

function agreeStage2(layouts: Stage2Layout[]): Stage2Layout {
  const first = layouts[0]!;
  for (let i = 1; i < layouts.length; i++) {
    const next = layouts[i]!;
    if (layoutsDisagree(first.layout, next.layout)) {
      throw new LogicException(
        `Container layout contradiction: ${first.layout} vs ${next.layout}`,
      );
    }
  }
  const compass = layouts.find((l) => isCompassLayout(l.layout));
  return compass ?? first;
}

/** Axis combine writes an explicit non-layout. */
function axisCombineLayout(out: CompoundGroup): void {
  out.setLayout(null, LayoutSetPoint.FIXED_ON_CREATION, false);
}

/** Stage-1 along-axis link fixes polarity and aligns layer-capable children. */
function alongAxisLinkLayout(
  out: CompoundGroup,
  plane: MergePlane,
  priority: number,
): boolean {
  const link = out.a.getLink(out.b);
  const alongAxis =
    link?.direction != null &&
    axisDirectedAcceptsLink(link.direction, plane) &&
    (priority === AXIS_SINGLE_NEIGHBOUR ||
      priority === AXIS_MULTI_NEIGHBOUR ||
      priority >= ILLEGAL_PRIORITY);
  if (!alongAxis || link?.direction == null) return false;
  const layout = GroupPhase.getLayoutForDirection(link.direction);
  if (layout == null) return false;
  out.setLayout(layout, LayoutSetPoint.FIXED_ON_CREATION, canSetAligned(out.a, out.b));
  return true;
}

function liveContainers(
  out: CompoundGroup,
  ms: DirectedMergeState,
  plane: MergePlane,
): Rectangular[] {
  const commons = ms.getCommonLiveContainers(out.a, out.b, plane);
  if (commons.length > 0) return commons;
  return out.a.containerOrientations
    .map((o) => o.container)
    .filter((c) => orientationFor(out.b, c) != null);
}

/**
 * Stage-1 axis merge follows the along-axis link. Stage-2 perpendicular
 * merges follow the cross-axis link. Stage-3 live-container merges use the
 * named layout rules. Axis-combine sets null FIXED.
 */
export function identifyCombinedGroupLayout(
  out: CompoundGroup,
  ms: DirectedMergeState,
  mo?: DirectedMergeOption,
): void {
  const outPlane = DirectedGroupAxis.getState(out);
  out.containerOrientations = mergeOrientations(out.a, out.b, (cont) =>
    ms.isContainerIncomplete(cont, outPlane),
  );

  if (mo != null && mo.overrideMergePlane === MergePlane.UNDIRECTED) {
    axisCombineLayout(out);
    return;
  }

  const priority = mo?.priority ?? ILLEGAL_PRIORITY;
  if (alongAxisLinkLayout(out, outPlane, priority)) return;

  if (priority === AXIS_COMBINE) {
    axisCombineLayout(out);
    return;
  }

  const containers = liveContainers(out, ms, outPlane);
  const kind =
    priority < ILLEGAL_PRIORITY ? priority : classifyFallback(out, outPlane);
  const layouts: Stage2Layout[] = [];
  for (const c of containers) {
    const layout = stage2ForContainer(out, outPlane, c, kind);
    if (layout != null) layouts.push(layout);
  }
  if (layouts.length === 0) {
    const link = out.a.getLink(out.b);
    if (link?.direction != null) {
      const layout = GroupPhase.getLayoutForDirection(link.direction);
      if (layout != null) {
        out.setLayout(layout, LayoutSetPoint.FIXED_ON_CREATION, false);
      }
    }
    return;
  }
  const chosen = agreeStage2(layouts);
  out.setLayout(
    chosen.layout,
    chosen.setPoint,
    singleLeaverSidesAligned(out.a, out.b, containers),
  );
  if (chosen.clearFacing) {
    for (const c of containers) clearFacing(out, c);
  }
}

function classifyFallback(out: CompoundGroup, plane: MergePlane): number {
  const link = out.a.getLink(out.b);
  if (link?.direction != null && !axisDirectedAcceptsLink(link.direction, plane)) {
    return PERP_LINKED;
  }
  if (link != null && link.direction == null) return CONTAINER_UNDIRECTED;
  for (const oa of out.a.containerOrientations) {
    const ob = orientationFor(out.b, oa.container);
    if (ob == null) continue;
    if (isCompassDirection(oa.direction) && oa.direction === ob.direction) {
      return CONTAINER_SAME_SIDE;
    }
    if (
      (oa.direction === "body" || oa.direction == null) &&
      (ob.direction === "body" || ob.direction == null)
    ) {
      return CONTAINER_CONTENTS;
    }
    return CONTAINER_SIDES;
  }
  return CONTAINER_CONTENTS;
}
