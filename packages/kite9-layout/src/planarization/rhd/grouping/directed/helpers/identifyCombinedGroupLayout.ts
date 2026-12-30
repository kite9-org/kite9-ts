import {
  Direction,
  Layout,
  reverseDirection,
  type Rectangular,
} from "@kite9/model";
import { LogicException } from "../../../../../logging/LogicException.js";
import { GroupPhase } from "../../../GroupPhase.js";
import {
  fusesLayers,
  LayoutPurpose,
  type CompoundGroup,
} from "../../basic/group/CompoundGroup.js";
import {
  canAdjacentSides,
  canOppositeSides,
  compassRoles,
  hasRole,
  isBodyOnly,
  mergeOrientations,
  orientationFor,
  singleCompassRole,
} from "../../basic/group/container-orientation.js";
import {
  isCompoundGroup,
  isLeafGroup,
  type ContainerOrientation,
  type Group,
} from "../../basic/group/Group.js";
import { leafContainer } from "../../basic/group/LeafGroup.js";
import { DirectedGroupAxis } from "../group/DirectedGroupAxis.js";
import type { DirectedMergeOption } from "../merge/DirectedMergeOption.js";
import type { DirectedMergeState } from "../merge/DirectedMergeState.js";
import { MergePlane } from "../merge/MergePlane.js";
import {
  AXIS_COMBINE,
  AXIS_CONTAINER_NEIGHBOUR,
  AXIS_CONTAINER_OPPOSITE_SIDES,
  AXIS_MULTI_NEIGHBOUR,
  AXIS_SINGLE_NEIGHBOUR,
  CONTAINER_AXIS_SIDE,
  CONTAINER_NEIGHBOUR,
  CONTAINER_PERP_SIDE,
  CONTAINER_SIDE_PERFECT,
  CONTAINER_SIDE_PERP_LINKS,
  CONTAINER_UNDIRECTED,
  ILLEGAL_PRIORITY,
  PERP_LINKED,
  layoutPurposeForMergeKind,
  mergePriorityBase,
} from "../merge/priorities.js";
import {
  axisDirectedAcceptsLink,
  containerAxisSides,
  containerOtherSides,
} from "../rules/predicates.js";

type SidePair = {
  container: Rectangular;
  oa: ContainerOrientation;
  ob: ContainerOrientation;
};

/** Leaf, or compound whose purpose is LAYERS — can participate in a single layer. */
function isLayerCapable(g: Group): boolean {
  return !isCompoundGroup(g) || fusesLayers(g);
}

/** LAYERS only when this compound fuses; otherwise order without joining layers. */
function purposeForFusion(fuses: boolean): LayoutPurpose {
  return fuses ? LayoutPurpose.LAYERS : LayoutPurpose.LAYER_ORDERING;
}

function isSingleDirectedLeaver(o: ContainerOrientation): boolean {
  return singleCompassRole(o) != null && o.count === 1 && o.total === 1;
}

function orientationBlocksAligned(o: ContainerOrientation): boolean {
  return o.roles.length !== 1 || o.roles[0] === "body" || o.count !== 1 || o.total !== 1;
}

/**
 * Layer fusion only when both children are layer-capable, and any provided
 * orientations are single-leaf buckets (1/1, not body or multi-role).
 */
export function canSetAligned(
  a: Group,
  b: Group,
  oa?: ContainerOrientation,
  ob?: ContainerOrientation,
): boolean {
  if (!isLayerCapable(a) || !isLayerCapable(b)) return false;
  if (oa != null && orientationBlocksAligned(oa)) {
    return false;
  }
  if (ob != null && orientationBlocksAligned(ob)) {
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
    if (!canOppositeSides(singleCompassRole(oa), singleCompassRole(ob))) continue;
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

/** X-first builds left/right layers; Y-first builds up/down layers. */
function constructionAxisLayout(plane: MergePlane): Layout | null {
  if (plane === MergePlane.Y_FIRST_MERGE) return Layout.VERTICAL;
  if (plane === MergePlane.X_FIRST_MERGE) return Layout.HORIZONTAL;
  return null;
}

/**
 * After layers, X-first orders on up/down; Y-first on left/right.
 * An uncommitted plane leaves the axis open for crossing scores.
 */
function orderingAxisLayout(plane: MergePlane): Layout | null {
  if (plane === MergePlane.Y_FIRST_MERGE) return Layout.HORIZONTAL;
  if (plane === MergePlane.X_FIRST_MERGE) return Layout.VERTICAL;
  return null;
}

/**
 * Axis-side bounds finish extents on the construction axis. Other-side
 * bounds set the remaining extents on the ordering axis.
 */
function boundsAxisLayout(kind: number, plane: MergePlane): Layout | null {
  if (mergePriorityBase(kind) === CONTAINER_PERP_SIDE) {
    return orderingAxisLayout(plane);
  }
  return constructionAxisLayout(plane);
}

function layoutFitsAxis(layout: Layout, axis: Layout | null): boolean {
  return axis == null || toAxisLayout(layout) === axis;
}

function layoutFromContainer(container: Rectangular): Layout | null {
  const layout = container.getLayout();
  if (layout == null) return null;
  if (
    layout === Layout.LEFT ||
    layout === Layout.RIGHT ||
    layout === Layout.UP ||
    layout === Layout.DOWN ||
    layout === Layout.HORIZONTAL ||
    layout === Layout.VERTICAL
  ) {
    return layout;
  }
  return null;
}

function sideTowardPort(port: Direction, portOnB: boolean): Layout | null {
  const dir = portOnB ? port : reverseDirection(port);
  return GroupPhase.getLayoutForDirection(dir);
}

function sidePair(out: CompoundGroup, container: Rectangular): SidePair | null {
  const oa = orientationFor(out.a, container);
  const ob = orientationFor(out.b, container);
  if (oa == null || ob == null) return null;
  return { container, oa, ob };
}

function linkLayout(out: CompoundGroup): Layout | null {
  const link = out.a.getLink(out.b);
  if (link?.direction == null) return null;
  return GroupPhase.getLayoutForDirection(link.direction);
}

/** Opposite sides place A toward B along B's side. */
function oppositeSidesLayout(pair: SidePair): Layout | null {
  const sa = singleCompassRole(pair.oa);
  const sb = singleCompassRole(pair.ob);
  if (!canOppositeSides(sa, sb) || sb == null) return null;
  return sideTowardPort(sb, true);
}

/** Adjacent L-shape can follow either port; the caller keeps the bounds-axis one. */
function adjacentSidesLayouts(pair: SidePair): Layout[] {
  const sa = singleCompassRole(pair.oa);
  const sb = singleCompassRole(pair.ob);
  if (!canAdjacentSides(sa, sb) || sa == null || sb == null) return [];
  const layouts: Layout[] = [];
  const fromA = sideTowardPort(sa, false);
  const fromB = sideTowardPort(sb, true);
  if (fromA != null) layouts.push(fromA);
  if (fromB != null) layouts.push(fromB);
  return layouts;
}

/** Compass roles present on one child and absent on the other follow those ports. */
function sideTowardRemainderLayouts(pair: SidePair): Layout[] {
  const layouts: Layout[] = [];
  for (const side of compassRoles(pair.ob)) {
    if (hasRole(pair.oa, side)) continue;
    const layout = sideTowardPort(side, true);
    if (layout != null) layouts.push(layout);
  }
  for (const side of compassRoles(pair.oa)) {
    if (hasRole(pair.ob, side)) continue;
    const layout = sideTowardPort(side, false);
    if (layout != null) layouts.push(layout);
  }
  return layouts;
}

function boundsPortLayouts(pair: SidePair): Layout[] {
  const opposite = oppositeSidesLayout(pair);
  if (opposite != null) return [opposite];
  const adjacent = adjacentSidesLayouts(pair);
  if (adjacent.length > 0) return adjacent;
  return sideTowardRemainderLayouts(pair);
}

function agreedLayout(layouts: Layout[]): Layout | null {
  const first = layouts[0]!;
  for (let i = 1; i < layouts.length; i++) {
    if (layoutsDisagree(first, layouts[i]!)) return null;
  }
  return layouts.find((l) => isCompassLayout(l)) ?? first;
}

function agreeLayouts(layouts: Layout[]): Layout {
  const first = layouts[0]!;
  for (let i = 1; i < layouts.length; i++) {
    const next = layouts[i]!;
    if (layoutsDisagree(first, next)) {
      throw new LogicException(
        `Container layout contradiction: ${first} vs ${next}`,
      );
    }
  }
  return layouts.find((l) => isCompassLayout(l)) ?? first;
}

function purposeForKind(kind: number): LayoutPurpose {
  return layoutPurposeForMergeKind(kind) as LayoutPurpose;
}

/** Immediate leaf containers under a group, matching placement `sideContainerIds`. */
function groupContainerIds(g: Group): string[] {
  const ids = new Set<string>();
  const seenLeaf = new Set<number>();
  const seenCompound = new Set<number>();
  const walk = (node: Group): void => {
    if (isLeafGroup(node)) {
      if (seenLeaf.has(node.groupNumber)) return;
      seenLeaf.add(node.groupNumber);
      ids.add(leafContainer(node).getID());
      return;
    }
    if (!isCompoundGroup(node) || seenCompound.has(node.groupNumber)) return;
    seenCompound.add(node.groupNumber);
    walk(node.a);
    walk(node.b);
  };
  walk(g);
  return [...ids];
}

/** Same container-id sets are ordering; any difference is bounds. */
function sidesHaveSameContainers(a: Group, b: Group): boolean {
  const left = [...new Set(groupContainerIds(a))].sort();
  const right = [...new Set(groupContainerIds(b))].sort();
  return left.length === right.length && left.every((id, i) => id === right[i]);
}

function isSidesMerge(kind: number): boolean {
  const base = mergePriorityBase(kind);
  return base === CONTAINER_AXIS_SIDE || base === CONTAINER_PERP_SIDE;
}

/** Axis combine writes an explicit non-layout. */
function axisCombineLayout(out: CompoundGroup): void {
  out.setLayout(null, null);
}

/** Stage-1 along-axis link fixes polarity. Purpose is LAYERS only when the children can fuse. */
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
  if (!layoutFitsAxis(layout, constructionAxisLayout(plane))) return false;
  out.setLayout(layout, purposeForFusion(canSetAligned(out.a, out.b)));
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
 * LAYER_ORDERING stays on the plane's ordering axis. A cross-axis link may
 * close UP/DOWN or LEFT/RIGHT; same-side stacks leave that axis open.
 */
function layerOrderingLayout(
  out: CompoundGroup,
  plane: MergePlane,
): Layout | null {
  const axis = orderingAxisLayout(plane);
  const linked = linkLayout(out);
  if (linked != null && layoutFitsAxis(linked, axis)) return linked;
  return axis;
}

/**
 * CONTAINER_BOUNDS sets container extents on the plane's bounds axis.
 * Port polarity is kept only when it lies on that axis. Disagreeing ports
 * leave that axis open for placement.
 */
function containerBoundsLayout(
  out: CompoundGroup,
  plane: MergePlane,
  kind: number,
  containers: readonly Rectangular[],
): Layout | null {
  const axis = boundsAxisLayout(kind, plane);
  const layouts: Layout[] = [];
  for (const c of containers) {
    const pair = sidePair(out, c);
    if (pair == null) continue;
    for (const port of boundsPortLayouts(pair)) {
      if (layoutFitsAxis(port, axis)) layouts.push(port);
    }
  }
  if (layouts.length === 0) return axis;
  return agreedLayout(layouts) ?? axis;
}

/**
 * CONTAINER_ORDERING follows a container's declared flow when present.
 * Otherwise layout stays open so placement can choose, or leave the
 * sides unordered when they do not share a leaf cell.
 */
function containerOrderingLayout(
  containers: readonly Rectangular[],
): Layout | null {
  const layouts: Layout[] = [];
  for (const c of containers) {
    const layout = layoutFromContainer(c);
    if (layout != null) layouts.push(layout);
  }
  if (layouts.length === 0) return null;
  return agreeLayouts(layouts);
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
    const side = singleCompassRole(oa);
    const obSide = singleCompassRole(ob);
    if (side != null && obSide === side) {
      return containerOtherSides(oa.container, plane).includes(side)
        ? AXIS_CONTAINER_NEIGHBOUR
        : CONTAINER_SIDE_PERFECT;
    }
    if (isBodyOnly(oa) && isBodyOnly(ob)) {
      return CONTAINER_NEIGHBOUR;
    }
    const axis = containerAxisSides(oa.container, plane);
    if (
      side != null &&
      obSide != null &&
      axis.includes(side) &&
      axis.includes(obSide) &&
      side !== obSide
    ) {
      return AXIS_CONTAINER_OPPOSITE_SIDES;
    }
    const other = containerOtherSides(oa.container, plane);
    const hasOther =
      other.some((s) => oa.roles.includes(s) || ob.roles.includes(s));
    return hasOther ? CONTAINER_PERP_SIDE : CONTAINER_AXIS_SIDE;
  }
  return CONTAINER_NEIGHBOUR;
}

/**
 * Layout and purpose follow the four grouping purposes. Purpose `LAYERS` is
 * written only when the compound fuses a layer. A layer-rung merge that
 * cannot fuse is `LAYER_ORDERING`. Opposite single-leaver sides that fuse
 * are `LAYERS` even when the merge kind is a sides join. The merge plane
 * chooses the axis: X-first constructs left/right layers, then orders on
 * up/down; Y-first constructs up/down layers, then orders on left/right.
 * Axis-side bounds finish the construction-axis extents; other-side bounds
 * set the remaining extents.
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
  let kind =
    priority < ILLEGAL_PRIORITY ? priority : classifyFallback(out, outPlane);
  if (mergePriorityBase(kind) === CONTAINER_SIDE_PERP_LINKS) {
    kind = classifyFallback(out, outPlane);
  }
  let purpose = purposeForKind(kind);
  if (
    purpose === LayoutPurpose.CONTAINER_BOUNDS ||
    purpose === LayoutPurpose.CONTAINER_ORDERING
  ) {
    purpose = sidesHaveSameContainers(out.a, out.b)
      ? LayoutPurpose.CONTAINER_ORDERING
      : LayoutPurpose.CONTAINER_BOUNDS;
  }

  if (purpose === LayoutPurpose.LAYERS) {
    const base = mergePriorityBase(kind);
    if (base === AXIS_CONTAINER_NEIGHBOUR) {
      // Edge nodes beside each other along the join axis: HORIZONTAL on
      // X-first fuses a row, VERTICAL on Y-first fuses a column.
      out.setLayout(
        constructionAxisLayout(outPlane),
        purposeForFusion(isLayerCapable(out.a) && isLayerCapable(out.b)),
      );
      return;
    }
    if (base === AXIS_CONTAINER_OPPOSITE_SIDES) {
      const layouts: Layout[] = [];
      for (const c of containers) {
        const pair = sidePair(out, c);
        if (pair == null) continue;
        const opposite = oppositeSidesLayout(pair);
        if (opposite != null) layouts.push(opposite);
      }
      out.setLayout(
        agreedLayout(layouts) ?? constructionAxisLayout(outPlane),
        purposeForFusion(isLayerCapable(out.a) && isLayerCapable(out.b)),
      );
      return;
    }
    const linked = linkLayout(out);
    if (linked != null && layoutFitsAxis(linked, constructionAxisLayout(outPlane))) {
      out.setLayout(linked, purposeForFusion(canSetAligned(out.a, out.b)));
    }
    return;
  }

  if (purpose === LayoutPurpose.LAYER_ORDERING) {
    // Construction-axis same-side stacks along the side: left/right share a
    // column, up/down share a row. That stack is the plane ordering axis.
    const layout =
      mergePriorityBase(kind) === CONTAINER_SIDE_PERFECT
        ? orderingAxisLayout(outPlane)
        : layerOrderingLayout(out, outPlane);
    out.setLayout(layout, purpose);
    return;
  }

  if (isSidesMerge(kind)) {
    const fuses = singleLeaverSidesAligned(out.a, out.b, containers);
    out.setLayout(
      containerBoundsLayout(out, outPlane, kind, containers),
      fuses ? LayoutPurpose.LAYERS : purpose,
    );
    return;
  }

  if (purpose === LayoutPurpose.CONTAINER_BOUNDS) {
    out.setLayout(
      containerBoundsLayout(out, outPlane, kind, containers),
      purpose,
    );
    return;
  }

  out.setLayout(containerOrderingLayout(containers), purpose);
}
