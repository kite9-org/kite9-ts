import {
  Direction,
  Layout,
  reverseDirection,
  rotateAntiClockwise,
  rotateClockwise,
  type Rectangular,
} from "@kite9/model";
import {
  isCompassDirection,
  orientationFor,
} from "../../basic/group/container-orientation.js";
import type { ContainerOrientationDirection, Group } from "../../basic/group/Group.js";
import type { ContainerStateInfo, DirectedMergeState } from "../merge/DirectedMergeState.js";
import { MergePlane } from "../merge/MergePlane.js";
import { DirectedGroupAxis } from "../group/DirectedGroupAxis.js";
import { DirectedLinkManager } from "../group/DirectedLinkManager.js";

/** First common live container on `mp`, if any. */
export function firstCommonLiveContainer(
  a: Group,
  b: Group,
  ms: DirectedMergeState,
  mp: MergePlane,
): Rectangular | null {
  return ms.getCommonLiveContainers(a, b, mp)[0] ?? null;
}

export function sharesLiveContainer(
  a: Group,
  b: Group,
  ms: DirectedMergeState,
  mp: MergePlane,
): boolean {
  return ms.getCommonLiveContainers(a, b, mp).length > 0;
}

/** True when `g` is a content of at least one container live on `mp`. */
export function inLiveContainer(
  g: Group,
  ms: DirectedMergeState,
  mp: MergePlane,
): boolean {
  for (const container of ms.containersFor(g)) {
    if (!ms.isContainerLive(container, mp)) continue;
    const csi = ms.getStateFor(container, mp);
    if (csi?.contents.has(g)) return true;
  }
  return false;
}

/** Cross-axis directed pairs may merge when either side is in a live container. */
export function eitherInLiveContainer(
  a: Group,
  b: Group,
  ms: DirectedMergeState,
  mp: MergePlane,
): boolean {
  return inLiveContainer(a, ms, mp) || inLiveContainer(b, ms, mp);
}

/**
 * True when `a` and `b` already share the parent created by merging them on the
 * other directed plane. The kept leaves still carry that link, which is
 * cross-axis on the new plane; it is not a fresh perpendicular merge.
 */
export function alreadyJoinedOnOtherPlane(a: Group, b: Group, mp: MergePlane): boolean {
  const aa = DirectedGroupAxis.getType(a);
  const bb = DirectedGroupAxis.getType(b);
  if (mp === MergePlane.X_FIRST_MERGE) {
    return aa.horizParentGroup != null && aa.horizParentGroup === bb.horizParentGroup;
  }
  if (mp === MergePlane.Y_FIRST_MERGE) {
    return aa.vertParentGroup != null && aa.vertParentGroup === bb.vertParentGroup;
  }
  return false;
}

/**
 * Same compass side on a shared live container.
 * Ordered `|Δorder|===1` and unordered same-side peers both qualify.
 */
export function isSameSidePair(
  a: Group,
  b: Group,
  ms: DirectedMergeState,
  mp: MergePlane,
): { container: Rectangular; direction: Direction } | null {
  for (const container of ms.getCommonLiveContainers(a, b, mp)) {
    const csi = ms.getStateFor(container, mp);
    if (csi == null) continue;
    const oa = orientationFor(a, container);
    const ob = orientationFor(b, container);
    if (oa == null || ob == null) continue;
    if (!isCompassDirection(oa.direction) || oa.direction !== ob.direction) continue;
    const bucket = csi.sideBuckets.get(oa.direction);
    if (bucket == null || !bucket.has(a) || !bucket.has(b)) continue;
    if (oa.order == null && ob.order == null) {
      return { container, direction: oa.direction };
    }
    if (oa.order == null || ob.order == null) continue;
    if (Math.abs(oa.order - ob.order) !== 1) continue;
    return { container, direction: oa.direction };
  }
  return null;
}

export function isContentsRole(d: ContainerOrientationDirection): boolean {
  return d === "body" || d == null;
}

export function isContentsGroup(
  g: Group,
  container: Rectangular,
): boolean {
  const o = orientationFor(g, container);
  if (o == null) return false;
  return isContentsRole(o.direction);
}

/** Unlinked body / null / mixed-without-remaining-side contents. */
export function isContentsPair(
  a: Group,
  b: Group,
  ms: DirectedMergeState,
  mp: MergePlane,
): Rectangular | null {
  for (const container of ms.getCommonLiveContainers(a, b, mp)) {
    const csi = ms.getStateFor(container, mp);
    if (csi == null) continue;
    if (isContentsMember(a, container, csi) && isContentsMember(b, container, csi)) {
      return container;
    }
  }
  return null;
}

function isContentsMember(
  g: Group,
  container: Rectangular,
  csi: ContainerStateInfo,
): boolean {
  const o = orientationFor(g, container);
  if (o == null) return false;
  if (o.direction === "body") return csi.bodyBucket.has(g);
  if (o.direction == null) return csi.nullBucket.has(g);
  if (o.direction === "mixed") {
    return csi.mixedBucket.has(g) && !csiHasCompassSide(csi);
  }
  return false;
}

export function csiHasCompassSide(csi: ContainerStateInfo): boolean {
  for (const bucket of csi.sideBuckets.values()) {
    if (bucket.size > 0) return true;
  }
  return false;
}

/**
 * Side assembly on a shared live container: side↔body, side↔null,
 * opposite sides, adjacent L-shape, mixed/remainder↔side, mixed×mixed with a remaining side.
 */
export function isSidesPair(
  a: Group,
  b: Group,
  ms: DirectedMergeState,
  mp: MergePlane,
): Rectangular | null {
  for (const container of ms.getCommonLiveContainers(a, b, mp)) {
    const csi = ms.getStateFor(container, mp);
    if (csi == null) continue;
    const oa = orientationFor(a, container);
    const ob = orientationFor(b, container);
    if (oa == null || ob == null) continue;
    if (oa.direction === ob.direction && isCompassDirection(oa.direction)) continue;
    const aSide = isCompassDirection(oa.direction);
    const bSide = isCompassDirection(ob.direction);
    if (aSide && bSide) return container;
    if (aSide && isRemainderOrContents(ob.direction)) return container;
    if (bSide && isRemainderOrContents(oa.direction)) return container;
    if (oa.direction === "mixed" && ob.direction === "mixed" && csiHasCompassSide(csi)) {
      return container;
    }
  }
  return null;
}

function isRemainderOrContents(d: ContainerOrientationDirection): boolean {
  return d === "body" || d === "mixed" || d == null;
}

export type DirectedNearestMatch = {
  direction: Direction;
  aGroups: ReadonlyArray<Group>;
  bGroups: ReadonlyArray<Group>;
};

/** Mutual nearest directed neighbours (not in-container-only). */
export function mutualDirectedNearest(
  a: Group,
  b: Group,
  mp: MergePlane,
): DirectedNearestMatch | null {
  const ld = a.getLink(b);
  if (ld == null || ld.direction == null) return null;
  const d = ld.direction;
  const mask = DirectedLinkManager.createMask(mp, true, false, d);
  const rmask = DirectedLinkManager.createMask(mp, true, false, reverseDirection(d));
  const aGroups = a.linkManager.subsetGroup(mask);
  const bGroups = b.linkManager.subsetGroup(rmask);
  if (!aGroups.includes(b) || !bGroups.includes(a)) return null;
  return { direction: d, aGroups, bGroups };
}

/**
 * Axis directed scorers skip cross-axis links (X-first + U/D, Y-first + L/R).
 */
export function axisDirectedAcceptsLink(d: Direction, mp: MergePlane): boolean {
  if (mp === MergePlane.X_FIRST_MERGE && (d === Direction.UP || d === Direction.DOWN)) {
    return false;
  }
  if (mp === MergePlane.Y_FIRST_MERGE && (d === Direction.LEFT || d === Direction.RIGHT)) {
    return false;
  }
  return true;
}

export function compatibleDirectedSubgroup(
  a: Group,
  aGroupsBack: ReadonlyArray<Group>,
  mp: MergePlane,
  d: Direction,
): boolean {
  if (aGroupsBack.length !== 1) return false;
  const perp1 = rotateAntiClockwise(d);
  const perp2 = rotateClockwise(d);
  return getPerpSize(a, mp, perp1) === 0 && getPerpSize(a, mp, perp2) === 0;
}

function getPerpSize(a: Group, mp: MergePlane, d: Direction): number {
  const perpMask = DirectedLinkManager.createMask(mp, false, true, d);
  return a.linkManager.subsetGroup(perpMask).length;
}

export function hasDirectedLeaversInLiveContainer(
  a: Group,
  axis: MergePlane,
  ms: DirectedMergeState,
): boolean {
  const mask = DirectedLinkManager.createMask(
    axis,
    true,
    true,
    Direction.UP,
    Direction.DOWN,
    Direction.LEFT,
    Direction.RIGHT,
  );
  const groupInLiveContainer = (g: Group): boolean => {
    const containers = ms.containersFor(g).map((k) => ms.isContainerLive(k, axis));
    return !containers.includes(false);
  };
  const inContainerLeavers = a.linkManager.subsetGroup(mask);
  return inContainerLeavers.filter((it) => groupInLiveContainer(it)).length > 0;
}

/** Leavers gate used by undirected/residual scorers. */
export function passesLeaversGate(a: Group, b: Group, mp: MergePlane, ms: DirectedMergeState): boolean {
  return (
    !hasDirectedLeaversInLiveContainer(a, mp, ms) ||
    !hasDirectedLeaversInLiveContainer(b, mp, ms)
  );
}

/** Ordered body neighbours on a matching container layout plane. */
export function orderedBodyOnPlane(
  containerLayout: Layout | null,
  mp: MergePlane,
): boolean {
  const horiz =
    containerLayout === Layout.LEFT ||
    containerLayout === Layout.RIGHT ||
    containerLayout === Layout.HORIZONTAL;
  const vert =
    containerLayout === Layout.UP ||
    containerLayout === Layout.DOWN ||
    containerLayout === Layout.VERTICAL;
  if (horiz) return mp === MergePlane.X_FIRST_MERGE || mp === MergePlane.UNDIRECTED;
  if (vert) return mp === MergePlane.Y_FIRST_MERGE || mp === MergePlane.UNDIRECTED;
  return true;
}
