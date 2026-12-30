import {
  Direction,
  Layout,
  reverseDirection,
  rotateAntiClockwise,
  rotateClockwise,
  type Rectangular,
} from "@kite9/model";
import {
  canOppositeSides,
  hasRole,
  isBodyOnly,
  isCompassDirection,
  orientationFor,
  singleCompassRole,
} from "../../basic/group/container-orientation.js";
import { fusesLayers } from "../../basic/group/CompoundGroup.js";
import {
  isCompoundGroup,
  isLeafGroup,
  type ContainerOrientation,
  type ContainerRole,
  type Group,
} from "../../basic/group/Group.js";
import type { ContainerStateInfo, DirectedMergeState } from "../merge/DirectedMergeState.js";
import { MergePlane } from "../merge/MergePlane.js";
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
    const side = singleCompassRole(oa);
    if (side == null || singleCompassRole(ob) !== side) continue;
    const bucket = csi.sideBuckets.get(side);
    if (bucket == null || !bucket.has(a) || !bucket.has(b)) continue;
    if (oa.order == null && ob.order == null) {
      return { container, direction: side };
    }
    if (oa.order == null || ob.order == null) continue;
    if (Math.abs(oa.order - ob.order) !== 1) continue;
    return { container, direction: side };
  }
  return null;
}

function sideOnList(
  hit: { container: Rectangular; direction: Direction } | null,
  sides: readonly Direction[],
): { container: Rectangular; direction: Direction } | null {
  if (hit == null) return null;
  return sides.includes(hit.direction) ? hit : null;
}

/**
 * Edge nodes that sit beside each other along the plane’s join axis.
 * X-first joins left/right, so the pair is on the top or bottom edge.
 * Y-first joins up/down, so the pair is on the left or right edge.
 */
export function isAxisContainerNeighbourPair(
  a: Group,
  b: Group,
  ms: DirectedMergeState,
  mp: MergePlane,
): { container: Rectangular; direction: Direction } | null {
  const hit = isSameSidePair(a, b, ms, mp);
  if (hit == null) return null;
  return sideOnList(hit, containerOtherSides(hit.container, mp));
}

/**
 * Same construction-axis side on a shared live container.
 * X-first: left or right. Y-first: up or down.
 */
export function isContainerSidePair(
  a: Group,
  b: Group,
  ms: DirectedMergeState,
  mp: MergePlane,
): { container: Rectangular; direction: Direction } | null {
  const hit = isSameSidePair(a, b, ms, mp);
  if (hit == null) return null;
  return sideOnList(hit, containerAxisSides(hit.container, mp));
}

function isLayerCapable(g: Group): boolean {
  return !isCompoundGroup(g) || fusesLayers(g);
}

function soleSideOccupant(
  csi: ContainerStateInfo,
  side: Direction,
  g: Group,
): boolean {
  const bucket = csi.sideBuckets.get(side);
  return bucket != null && bucket.size === 1 && bucket.has(g);
}

/**
 * Opposite construction-axis sides, empty body, one layer-capable group on
 * each side after neighbour fusion.
 */
export function isAxisContainerOppositeSidesPair(
  a: Group,
  b: Group,
  ms: DirectedMergeState,
  mp: MergePlane,
): Rectangular | null {
  if (!isLayerCapable(a) || !isLayerCapable(b)) return null;
  for (const container of ms.getCommonLiveContainers(a, b, mp)) {
    const csi = ms.getStateFor(container, mp);
    if (csi == null) continue;
    if (csi.bodyBucket.size > 0) continue;
    const oa = orientationFor(a, container);
    const ob = orientationFor(b, container);
    if (oa == null || ob == null) continue;
    const sa = singleCompassRole(oa);
    const sb = singleCompassRole(ob);
    if (!canOppositeSides(sa, sb) || sa == null || sb == null) continue;
    const axis = containerAxisSides(container, mp);
    if (!axis.includes(sa) || !axis.includes(sb)) continue;
    if (!soleSideOccupant(csi, sa, a) || !soleSideOccupant(csi, sb, b)) continue;
    return container;
  }
  return null;
}

export function isContentsGroup(
  g: Group,
  container: Rectangular,
): boolean {
  const o = orientationFor(g, container);
  return o != null && isBodyOnly(o);
}

/** Unlinked body contents on a shared live container. */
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
  return o != null && isBodyOnly(o) && csi.bodyBucket.has(g);
}

export function csiHasCompassSide(csi: ContainerStateInfo): boolean {
  for (const bucket of csi.sideBuckets.values()) {
    if (bucket.size > 0) return true;
  }
  return false;
}

/**
 * Axis sides for this plane. X-first owns left/right; Y-first owns up/down.
 * Undirected follows the container layout, else left/right.
 */
export function containerAxisSides(
  container: Rectangular,
  mp: MergePlane,
): readonly Direction[] {
  if (mp === MergePlane.Y_FIRST_MERGE) return [Direction.UP, Direction.DOWN];
  if (mp === MergePlane.X_FIRST_MERGE) return [Direction.LEFT, Direction.RIGHT];
  const layout = container.getLayout();
  if (
    layout === Layout.UP ||
    layout === Layout.DOWN ||
    layout === Layout.VERTICAL
  ) {
    return [Direction.UP, Direction.DOWN];
  }
  return [Direction.LEFT, Direction.RIGHT];
}

export function containerOtherSides(
  container: Rectangular,
  mp: MergePlane,
): readonly Direction[] {
  const axis = containerAxisSides(container, mp);
  return axis[0] === Direction.LEFT
    ? [Direction.UP, Direction.DOWN]
    : [Direction.LEFT, Direction.RIGHT];
}

function rolesWithinAxis(
  o: ContainerOrientation,
  axis: readonly Direction[],
): boolean {
  const allowed = new Set<ContainerRole>([...axis, "body"]);
  return o.roles.every((role) => allowed.has(role));
}

function hasOtherSide(
  o: ContainerOrientation,
  other: readonly Direction[],
): boolean {
  return other.some((side) => hasRole(o, side));
}

function pureSameSide(oa: ContainerOrientation, ob: ContainerOrientation): boolean {
  const side = singleCompassRole(oa);
  return side != null && singleCompassRole(ob) === side;
}

function hasBodyRole(o: ContainerOrientation): boolean {
  return isBodyOnly(o) || o.roles.includes("body");
}

function hasAxisSide(
  o: ContainerOrientation,
  axis: readonly Direction[],
): boolean {
  return axis.some((side) => hasRole(o, side));
}

/**
 * Axis-side to content: one child occupies a construction-axis side and the
 * other is body/content. Opposite pure sides with remaining body stay apart
 * until a side has joined the content.
 */
export function isAxisSidesPair(
  a: Group,
  b: Group,
  ms: DirectedMergeState,
  mp: MergePlane,
): Rectangular | null {
  for (const container of ms.getCommonLiveContainers(a, b, mp)) {
    const oa = orientationFor(a, container);
    const ob = orientationFor(b, container);
    if (oa == null || ob == null) continue;
    if (pureSameSide(oa, ob)) continue;
    if (isBodyOnly(oa) && isBodyOnly(ob)) continue;
    const axis = containerAxisSides(container, mp);
    if (!rolesWithinAxis(oa, axis) || !rolesWithinAxis(ob, axis)) continue;
    const aSide = hasAxisSide(oa, axis);
    const bSide = hasAxisSide(ob, axis);
    const aBody = hasBodyRole(oa);
    const bBody = hasBodyRole(ob);
    if ((aSide && bBody) || (bSide && aBody)) return container;
  }
  return null;
}

function outsidePair(g: Group, a: Group, b: Group): boolean {
  return g !== a && g !== b && !a.contains(g) && !b.contains(g);
}

function occupiesPerpSide(
  g: Group,
  container: Rectangular,
  mp: MergePlane,
): boolean {
  const o = orientationFor(g, container);
  if (o == null) return false;
  return containerOtherSides(container, mp).some((side) => hasRole(o, side));
}

/**
 * True when a live group outside `a ∪ b` occupies a perpendicular side of a
 * container that `a` or `b` also meets. Those are the perpendicular linked
 * groups a same-side stack would exclude.
 */
export function hasExternalPerpLinkedGroup(
  a: Group,
  b: Group,
  ms: DirectedMergeState,
  mp: MergePlane,
): boolean {
  const seen = new Set<Group>();
  for (const container of [...ms.containersFor(a), ...ms.containersFor(b)]) {
    if (!ms.isContainerLive(container, mp)) continue;
    const csi = ms.getStateFor(container, mp);
    if (csi == null) continue;
    for (const g of csi.contents) {
      if (seen.has(g)) continue;
      seen.add(g);
      if (!outsidePair(g, a, b)) continue;
      if (occupiesPerpSide(g, container, mp)) return true;
    }
  }
  return false;
}

function isSameSideOnContainer(
  a: Group,
  b: Group,
  container: Rectangular,
  ms: DirectedMergeState,
  mp: MergePlane,
): boolean {
  if (!ms.isContainerLive(container, mp)) return false;
  const csi = ms.getStateFor(container, mp);
  if (csi == null) return false;
  const oa = orientationFor(a, container);
  const ob = orientationFor(b, container);
  if (oa == null || ob == null) return false;
  const side = singleCompassRole(oa);
  if (side == null || singleCompassRole(ob) !== side) return false;
  if (!containerAxisSides(container, mp).includes(side)) return false;
  const bucket = csi.sideBuckets.get(side);
  if (bucket == null || !bucket.has(a) || !bucket.has(b)) return false;
  if (oa.order == null && ob.order == null) return true;
  if (oa.order == null || ob.order == null) return false;
  return Math.abs(oa.order - ob.order) === 1;
}

/**
 * True when `g` still has a live construction-axis same-side partner on
 * `container`. Side assembly waits while that partner can still stack
 * with `g` on the container being assembled.
 */
export function hasLiveSameSidePartner(
  g: Group,
  container: Rectangular,
  ms: DirectedMergeState,
  mp: MergePlane,
): boolean {
  if (!ms.isContainerLive(container, mp)) return false;
  const csi = ms.getStateFor(container, mp);
  if (csi == null) return false;
  const og = orientationFor(g, container);
  const side = og == null ? null : singleCompassRole(og);
  if (side == null) return false;
  if (!containerAxisSides(container, mp).includes(side)) return false;
  const bucket = csi.sideBuckets.get(side);
  if (bucket == null) return false;
  for (const other of bucket) {
    if (other === g) continue;
    if (isSameSideOnContainer(g, other, container, ms, mp)) return true;
  }
  return false;
}

function connectionLeavesContainer(
  from: { getContainer(): Rectangular | null },
  container: Rectangular,
): boolean {
  if (from === container) return true;
  let current: Rectangular | null = from.getContainer();
  while (current != null) {
    if (current === container) return true;
    current = current.getContainer();
  }
  return false;
}

/**
 * True when a lowest-level directed link leaves `g` along `side` of
 * `container`. Incoming hub ports face the partner but do not leave.
 */
function hasOutgoingDirectedLinkOnSide(
  g: Group,
  container: Rectangular,
  side: Direction,
): boolean {
  let found = false;
  g.processLowestLevelLinks({
    process(origin, _dest, ld) {
      if (found) return;
      if (ld.direction !== side) return;
      if (!isLeafGroup(origin)) return;
      const o = orientationFor(origin, container);
      if (o == null || !hasRole(o, side)) return;
      for (const connection of ld.connections) {
        if (connectionLeavesContainer(connection.getFrom(), container)) {
          found = true;
          return;
        }
      }
    },
  });
  return found;
}

function groupHasBlockingSameSidePartner(
  g: Group,
  shared: ReadonlySet<Rectangular>,
  ms: DirectedMergeState,
  mp: MergePlane,
): boolean {
  for (const container of ms.containersFor(g)) {
    if (!hasLiveSameSidePartner(g, container, ms, mp)) continue;
    if (shared.has(container)) return true;
    const o = orientationFor(g, container);
    const side = o == null ? null : singleCompassRole(o);
    if (side == null) continue;
    if (!axisDirectedAcceptsLink(side, mp)) continue;
    if (hasOutgoingDirectedLinkOnSide(g, container, side)) return true;
  }
  return false;
}

/**
 * True when side assembly should wait. A same-side partner on a live
 * container the pair shares always blocks. A partner on another live
 * container blocks only when that side still has an outgoing directed
 * axis link, so a multi-port source stacks before a neighbour completes.
 * Incoming hub ports do not block completing the source container.
 */
export function pairHasLiveSameSidePartner(
  a: Group,
  b: Group,
  ms: DirectedMergeState,
  mp: MergePlane,
): boolean {
  const shared = new Set(ms.getCommonLiveContainers(a, b, mp));
  return (
    groupHasBlockingSameSidePartner(a, shared, ms, mp) ||
    groupHasBlockingSameSidePartner(b, shared, ms, mp)
  );
}

/**
 * True when `g` is the only live occupant of every compass-side bucket it
 * occupies on `container`. That is a side that has gathered all of its
 * directed leavers on the container being assembled.
 */
export function isSideCompleteOnContainer(
  g: Group,
  container: Rectangular,
  ms: DirectedMergeState,
  mp: MergePlane,
): boolean {
  if (!ms.isContainerLive(container, mp)) return false;
  const csi = ms.getStateFor(container, mp);
  if (csi == null) return false;
  const o = orientationFor(g, container);
  if (o == null) return false;
  for (const role of o.roles) {
    if (!isCompassDirection(role)) continue;
    const bucket = csi.sideBuckets.get(role);
    if (bucket == null || bucket.size !== 1 || !bucket.has(g)) return false;
  }
  return true;
}

/**
 * Other-side assembly: at least one group carries an off-axis side, and the
 * pair is not a pure same-side stack.
 */
export function isOtherSidesPair(
  a: Group,
  b: Group,
  ms: DirectedMergeState,
  mp: MergePlane,
): Rectangular | null {
  for (const container of ms.getCommonLiveContainers(a, b, mp)) {
    const oa = orientationFor(a, container);
    const ob = orientationFor(b, container);
    if (oa == null || ob == null) continue;
    if (pureSameSide(oa, ob)) continue;
    if (isBodyOnly(oa) && isBodyOnly(ob)) continue;
    const other = containerOtherSides(container, mp);
    if (hasOtherSide(oa, other) || hasOtherSide(ob, other)) return container;
  }
  return null;
}

export type DirectedNearestMatch = {
  direction: Direction;
  aGroups: ReadonlyArray<Group>;
  bGroups: ReadonlyArray<Group>;
};

/**
 * Cross-glyph links stay out of container. A mutual single may still merge
 * across that gap; a multi-neighbour match waits until both groups share a
 * container. Same rule on both axes.
 */
export function perpLinkAllowsMerge(a: Group, b: Group, mp: MergePlane): boolean {
  const ld = a.getLink(b);
  if (ld != null && (ld as { inContainer?: boolean }).inContainer) return true;
  const hit = mutualDirectedNearest(a, b, mp);
  return hit != null && hit.aGroups.length === 1 && hit.bGroups.length === 1;
}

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
