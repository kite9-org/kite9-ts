import {
  Direction,
  Layout,
  reverseDirection,
  type DiagramElement,
  type Rectangular,
} from "@kite9/model";
import { isConnectedRectangular } from "../../../../../common/elements/TypeGuards.js";
import { GroupPhase } from "../../../GroupPhase.js";
import type { LinkDetail, LinkProcessor } from "../../../links/LinkManager.js";
import {
  LayoutSetPoint,
  type CompoundGroup,
} from "../../basic/group/CompoundGroup.js";
import {
  isBucketComplete,
  isCompassDirection,
  mergeOrientations,
  orientationFor,
  sharedIncompleteContainer,
  withOrientation,
} from "../../basic/group/container-orientation.js";
import { isCompoundGroup, type ContainerOrientation, type Group } from "../../basic/group/Group.js";
import { leafContainer, type LeafGroup } from "../../basic/group/LeafGroup.js";
import { DirectedGroupAxis } from "../group/DirectedGroupAxis.js";
import type { DirectedMergeOption } from "../merge/DirectedMergeOption.js";
import type { DirectedMergeState } from "../merge/DirectedMergeState.js";
import { MergePlane } from "../merge/MergePlane.js";

/** Leaf, or compound already marked aligned — can participate in a single layer. */
function isLayerCapable(g: Group): boolean {
  return !isCompoundGroup(g) || g.aligned;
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

/**
 * Buddy hub side is perpendicular to A↔B layout:
 * L/R alignedSide → vertical buddy; U/D → horizontal buddy.
 */
export function axisLayoutFromAlignedSide(side: Direction): Layout | null {
  switch (side) {
    case Direction.LEFT:
    case Direction.RIGHT:
      return Layout.VERTICAL;
    case Direction.UP:
    case Direction.DOWN:
      return Layout.HORIZONTAL;
    default:
      return null;
  }
}

function isLinkAgainstAxis(out: CompoundGroup, ld: LinkDetail): boolean {
  return (
    (DirectedGroupAxis.getState(out) === MergePlane.X_FIRST_MERGE &&
      GroupPhase.isVerticalDirection(ld.direction)) ||
    (DirectedGroupAxis.getState(out) === MergePlane.Y_FIRST_MERGE &&
      GroupPhase.isHorizontalDirection(ld.direction))
  );
}

function checkForInternalContradictions(
  out: CompoundGroup,
  ld1: LinkDetail | null,
  ld2: LinkDetail | null,
  ms: DirectedMergeState,
): void {
  if (ld1 == null && ld2 == null) {
    return;
  }

  // added for contradictions - break the least important one first.
  const ld = ld1!.linkRank > ld2!.linkRank ? ld2! : ld1!;

  // check that internals don't contradict the axis of the group
  if (isLinkAgainstAxis(out, ld)) {
    const bSet = new Set(ms.containersFor(out.b));
    const expandingContainers: Set<Rectangular> = new Set<Rectangular>();
    for (const k of ms.containersFor(out.a)) {
      if (bSet.has(k)) expandingContainers.add(k);
    }

    const isParentOrSelf = (x: DiagramElement | null, parent: DiagramElement): boolean => {
      if (x === parent) {
        return true;
      } else if (x == null) {
        return false;
      } else {
        return isParentOrSelf(x.getContainer(), parent);
      }
    };

    const getFirstExpandingContainer = (from: Rectangular | null): Rectangular | null => {
      if (from != null && expandingContainers.has(from)) {
        return from;
      } else if (isConnectedRectangular(from)) {
        return getFirstExpandingContainer(from.getContainer());
      } else {
        return null;
      }
    };

    /**
     * The aim of this test is to make sure we don't allow a container to be non-square
     */
    const axisChecker: LinkProcessor = {
      process: (originatingGroup, destinationGroup, ld3) => {
        if (isLinkAgainstAxis(out, ld3)) {
          const from = leafContainer(originatingGroup as LeafGroup);
          const to = leafContainer(destinationGroup as LeafGroup);
          const fromExpanded = getFirstExpandingContainer(from);
          const toExpanded = getFirstExpandingContainer(to);
          if (fromExpanded != null && !isParentOrSelf(to, fromExpanded)) {
            // from has been expanded, from outside itself
            ms.contradictionHandler.setContradicting(ld3.connections, false);
            return;
          }
          if (toExpanded != null && !isParentOrSelf(from, toExpanded)) {
            // from has been expanded, from outside itself
            ms.contradictionHandler.setContradicting(ld3.connections, false);
            return;
          }
        }
      },
    };
    ld1!.processLowestLevel(axisChecker);
  }
}

function clearFacing(out: CompoundGroup, container: Rectangular): void {
  out.containerOrientations = out.containerOrientations.map((o) =>
    o.container === container ? withOrientation(o, { direction: null, order: null }) : o,
  );
}

function applyCompleteSharedContainer(
  out: CompoundGroup,
  oa: ContainerOrientation,
  ob: ContainerOrientation,
): void {
  const sa = oa.direction;
  const sb = ob.direction;
  const container = oa.container;

  if (isCompassDirection(sa) && isCompassDirection(sb)) {
    if (sa === sb) {
      const axis = axisLayoutFromAlignedSide(sa);
      if (axis != null) {
        out.setLayout(axis, LayoutSetPoint.AXIS_FORCED, canSetAligned(out.a, out.b, oa, ob));
      }
      return;
    }
    if (reverseDirection(sa) === sb) {
      const polarity = GroupPhase.getLayoutForDirection(sb);
      if (polarity != null) {
        out.setLayout(
          polarity,
          LayoutSetPoint.FIXED_ON_CREATION,
          canSetAligned(out.a, out.b, oa, ob),
        );
      }
      clearFacing(out, container);
      return;
    }
    out.setLayout(null, LayoutSetPoint.FIXED_ON_CREATION, false);
    clearFacing(out, container);
    return;
  }

  if (isCompassDirection(sb) && sa == null) {
    const polarity = GroupPhase.getLayoutForDirection(sb);
    if (polarity != null) {
      out.setLayout(
        polarity,
        LayoutSetPoint.FIXED_ON_CREATION,
        canSetAligned(out.a, out.b, undefined, ob),
      );
    }
    clearFacing(out, container);
    return;
  }
  if (isCompassDirection(sa) && sb == null) {
    const polarity = GroupPhase.getLayoutForDirection(reverseDirection(sa));
    if (polarity != null) {
      out.setLayout(
        polarity,
        LayoutSetPoint.FIXED_ON_CREATION,
        canSetAligned(out.a, out.b, oa, undefined),
      );
    }
    clearFacing(out, container);
    return;
  }
}

function applyBuildingBucket(
  out: CompoundGroup,
  oa: ContainerOrientation,
  ob: ContainerOrientation,
  container: Rectangular,
): void {
  const aligned = canSetAligned(out.a, out.b, oa, ob);
  if (oa.direction === "body" && ob.direction === "body") {
    const layout = container.getLayout();
    if (layout === Layout.HORIZONTAL || layout === Layout.VERTICAL) {
      out.setLayout(layout, LayoutSetPoint.AXIS_FORCED, aligned);
    } else if (
      layout === Layout.LEFT ||
      layout === Layout.RIGHT ||
      layout === Layout.UP ||
      layout === Layout.DOWN
    ) {
      out.setLayout(layout, LayoutSetPoint.FIXED_ON_CREATION, aligned);
    }
    return;
  }

  if (
    isCompassDirection(oa.direction) &&
    isCompassDirection(ob.direction) &&
    oa.direction === ob.direction
  ) {
    const axis = axisLayoutFromAlignedSide(oa.direction);
    if (axis != null) out.setLayout(axis, LayoutSetPoint.AXIS_FORCED, aligned);
  }
}

function getAxisLayoutForContainer(c: Rectangular | null): Layout | null {
  if (c == null) return null;
  let layoutDirection = c.getLayout();
  if (layoutDirection != null) {
    layoutDirection = toAxisLayout(layoutDirection);
  }
  return layoutDirection;
}

function getCommonContainer(out: CompoundGroup, ms: DirectedMergeState): Rectangular | null {
  const mp = DirectedGroupAxis.getState(out);
  const bSet = new Set(ms.containersFor(out.b));
  let common: Rectangular | null = null;
  for (const container of ms.containersFor(out.a)) {
    if (bSet.has(container) && ms.isContainerLive(container, mp)) {
      if (common?.getLayout() == null) {
        common = container;
      }
    }
  }
  return common;
}

/**
 * Decides layout set-point (numbered hierarchy in basic/group README):
 * 1. Shared incomplete container → complete vs building bucket
 * 2. Else directed internal edge / buddy TBD
 */
export function identifyCombinedGroupLayout(
  out: CompoundGroup,
  ms: DirectedMergeState,
  mo?: DirectedMergeOption,
): void {

  if (mo != null && mo.overrideMergePlane === MergePlane.UNDIRECTED) {
    const outPlane = DirectedGroupAxis.getState(out);
    out.containerOrientations = mergeOrientations(out.a, out.b, (cont) =>
      ms.isContainerIncomplete(cont, outPlane),
    );
    out.setLayout(null, LayoutSetPoint.FIXED_ON_CREATION, false);
    return;
  }

  const c = getCommonContainer(out, ms);
  const containerAxis = getAxisLayoutForContainer(c);
  checkForInternalContradictions(out, out.internalLinkA, out.internalLinkB, ms);

  const lda = out.internalLinkA;
  const ldb = out.internalLinkB;

  let fromLink: Layout | null = null;
  if (lda != null && ldb != null) {
    fromLink = GroupPhase.getLayoutForDirection(
      ms.contradictionHandler.checkContradiction(
        lda.direction,
        lda.isOrderingLink,
        lda.linkRank,
        lda.connections,
        reverseDirection(ldb.direction),
        ldb.isOrderingLink,
        ldb.linkRank,
        ldb.connections,
        containerAxis,
      ),
    );
  } else if (lda != null) {
    fromLink = GroupPhase.getLayoutForDirection(lda.direction);
  } else if (ldb != null) {
    fromLink = GroupPhase.getLayoutForDirection(ldb.direction);
  }

  const outPlane = DirectedGroupAxis.getState(out);
  out.containerOrientations = mergeOrientations(out.a, out.b, (cont) =>
    ms.isContainerIncomplete(cont, outPlane),
  );

  const shared = sharedIncompleteContainer(out.a, out.b);
  if (shared != null) {
    const oa = orientationFor(out.a, shared.container)!;
    const ob = orientationFor(out.b, shared.container)!;
    const bothComplete = isBucketComplete(oa) && isBucketComplete(ob);

    if (fromLink != null) {
      out.setLayout(
        fromLink,
        LayoutSetPoint.FIXED_ON_CREATION,
        canSetAligned(out.a, out.b, oa, ob),
      );
      clearFacing(out, shared.container);
      return;
    }

    if (bothComplete) {
      applyCompleteSharedContainer(out, oa, ob);
      return;
    }

    applyBuildingBucket(out, oa, ob, shared.container);
    if (out.layout != null) return;
  } else if (fromLink != null) {
    out.setLayout(
      fromLink,
      LayoutSetPoint.FIXED_ON_CREATION,
      canSetAligned(out.a, out.b),
    );
    return;
  }

  if (out.layout == null && mo?.alignedDirection != null) {
    const buddyAxis = axisLayoutFromAlignedSide(mo.alignedDirection);
    if (buddyAxis != null) {
      out.setLayout(buddyAxis, LayoutSetPoint.AXIS_FORCED, false);
    }
  }

  if (out.layout == null && c != null && containerAxis != null) {
    out.setLayout(
      containerAxis,
      LayoutSetPoint.AXIS_FORCED,
      canSetAligned(out.a, out.b),
    );
  }
}
