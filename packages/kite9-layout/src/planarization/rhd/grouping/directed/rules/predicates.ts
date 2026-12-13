import {
  Direction,
  Layout,
  reverseDirection,
  rotateAntiClockwise,
  rotateClockwise,
  type Rectangular,
} from "@kite9/model";
import {
  canAdjacentSides,
  canCompletePair,
  canOppositeSides,
  isBucketComplete,
  isCompassDirection,
  orientationFor,
  sharedIncompleteContainer,
} from "../../basic/group/container-orientation.js";
import type { ContainerOrientationDirection, Group } from "../../basic/group/Group.js";
import type { DirectedMergeState } from "../merge/DirectedMergeState.js";
import { MergePlane } from "../merge/MergePlane.js";
import { DirectedGroupAxis } from "../group/DirectedGroupAxis.js";
import { DirectedLinkManager } from "../group/DirectedLinkManager.js";
import { sameNeighbours } from "./buddy-quality.js";

function isLiveOnPlaneOrUndirected(
  ms: DirectedMergeState,
  c: Rectangular,
  mp: MergePlane,
): boolean {
  return (
    ms.isContainerLive(c, mp) ||
    (mp !== MergePlane.UNDIRECTED && ms.isContainerLive(c, MergePlane.UNDIRECTED))
  );
}

export function sharedLiveIncomplete(
  a: Group,
  b: Group,
  ms: DirectedMergeState,
): { container: Rectangular; oa: NonNullable<ReturnType<typeof orientationFor>>; ob: NonNullable<ReturnType<typeof orientationFor>> } | null {
  const shared = sharedIncompleteContainer(a, b);
  if (shared == null) return null;
  const mp =
    DirectedGroupAxis.getMergePlane(a, b) ?? DirectedGroupAxis.getState(a);
  if (!isLiveOnPlaneOrUndirected(ms, shared.container, mp)) return null;
  const oa = orientationFor(a, shared.container);
  const ob = orientationFor(b, shared.container);
  if (oa == null || ob == null) return null;
  return { container: shared.container, oa, ob };
}

/**
 * Same-orientation body/side on a shared live incomplete container:
 * ordered peers with `|Δorder| === 1`, or unordered same-side peers (both `order` null,
 * e.g. `-dlN` stubs) that still need to unify on that side.
 */
export function isSameOrientationPair(
  a: Group,
  b: Group,
  ms: DirectedMergeState,
): { container: Rectangular; direction: Exclude<ContainerOrientationDirection, "mixed" | null> } | null {
  const shared = sharedLiveIncomplete(a, b, ms);
  if (shared == null) return null;
  const { oa, ob, container } = shared;
  if (oa.direction !== ob.direction) return null;
  if (oa.direction === "mixed" || oa.direction == null) return null;
  if (oa.order == null && ob.order == null) {
    return { container, direction: oa.direction };
  }
  if (oa.order == null || ob.order == null) return null;
  if (Math.abs(oa.order - ob.order) !== 1) return null;
  return { container, direction: oa.direction };
}

/**
 * Ordered plane map: true = along-axis for that plane, false = cross, null = no match.
 * L/R sides → Y-first; U/D → X-first; body → container layout.
 * UNDIRECTED pairs (no link) still do L/R on Y and U/D on X; treat UNDIRECTED as along
 * so SameOrientationScorer can score AXIS_SINGLE before a plane is committed.
 */
export function orderedPlaneAlong(
  direction: Direction | "body",
  containerLayout: Layout | null,
  mp: MergePlane,
): boolean | null {
  if (direction === "body") {
    const horiz =
      containerLayout === Layout.LEFT ||
      containerLayout === Layout.RIGHT ||
      containerLayout === Layout.HORIZONTAL;
    const vert =
      containerLayout === Layout.UP ||
      containerLayout === Layout.DOWN ||
      containerLayout === Layout.VERTICAL;
    if (horiz) return mp === MergePlane.X_FIRST_MERGE;
    if (vert) return mp === MergePlane.Y_FIRST_MERGE;
    return null;
  }
  if (!isCompassDirection(direction)) return null;
  if (direction === Direction.LEFT || direction === Direction.RIGHT) {
    return mp === MergePlane.Y_FIRST_MERGE || mp === MergePlane.UNDIRECTED;
  }
  return mp === MergePlane.X_FIRST_MERGE || mp === MergePlane.UNDIRECTED;
}

/** Bucket-complete completion partners on a shared live incomplete container. */
export function isBucketCompleteCompletionPair(
  a: Group,
  b: Group,
  ms: DirectedMergeState,
): {
  container: Rectangular;
  oaDir: ContainerOrientationDirection;
  obDir: ContainerOrientationDirection;
} | null {
  const shared = sharedLiveIncomplete(a, b, ms);
  if (shared == null) return null;
  const { oa, ob, container } = shared;
  if (oa.direction === "mixed" || ob.direction === "mixed") return null;
  if (!isBucketComplete(oa) || !isBucketComplete(ob)) return null;
  if (!canCompletePair(oa.direction, ob.direction)) return null;
  return { container, oaDir: oa.direction, obDir: ob.direction };
}

/**
 * Completion plane map: true = along, false = cross, null = no match.
 * L-shape adjacent → always cross (false). Opposite/compass → side normal.
 */
export function completionPlaneAlong(
  a: ContainerOrientationDirection,
  b: ContainerOrientationDirection,
  containerLayout: Layout | null,
  mp: MergePlane,
): boolean | null {
  if (canAdjacentSides(a, b)) {
    return false;
  }
  if (canOppositeSides(a, b) || isCompassDirection(a) || isCompassDirection(b)) {
    const compass = isCompassDirection(a) ? a : (b as Direction);
    if (compass === Direction.LEFT || compass === Direction.RIGHT) {
      return mp === MergePlane.X_FIRST_MERGE;
    }
    return mp === MergePlane.Y_FIRST_MERGE;
  }
  if (a === "body" || b === "body") {
    const horiz =
      containerLayout === Layout.LEFT ||
      containerLayout === Layout.RIGHT ||
      containerLayout === Layout.HORIZONTAL;
    const vert =
      containerLayout === Layout.UP ||
      containerLayout === Layout.DOWN ||
      containerLayout === Layout.VERTICAL;
    if (horiz) return mp === MergePlane.X_FIRST_MERGE;
    if (vert) return mp === MergePlane.Y_FIRST_MERGE;
    return null;
  }
  return null;
}

/**
 * True when `partner` is a single-sided seed stub toward `self`: one directed
 * NN (self) and no sibling live groups on the same incomplete container.
 * Allows A–Av seeds while blocking midchain attaches into multi-sided glyphs.
 */
export function isDirectedStubPartner(
  self: Group,
  partner: Group,
  mp: MergePlane,
  ms: DirectedMergeState,
): boolean {
  const mask = DirectedLinkManager.createMask(
    mp,
    true,
    false,
    Direction.UP,
    Direction.DOWN,
    Direction.LEFT,
    Direction.RIGHT,
  );
  const neighbours = partner.linkManager.subsetGroup(mask);
  if (!(neighbours.length === 1 && neighbours[0] === self)) return false;
  for (const o of partner.containerOrientations) {
    if (
      !isLiveOnPlaneOrUndirected(ms, o.container, mp) ||
      !ms.isContainerIncomplete(o.container, mp)
    ) {
      continue;
    }
    for (const other of ms.groups()) {
      if (other === partner) continue;
      if (orientationFor(other, o.container) != null) return false;
    }
  }
  return true;
}

/** True when `g` has a live incomplete container with an orthogonal compass sibling. */
export function hasOrthogonalLiveSides(g: Group, ms: DirectedMergeState): boolean {
  const mp = DirectedGroupAxis.getState(g);
  for (const o of g.containerOrientations) {
    if (!isCompassDirection(o.direction)) continue;
    if (
      !isLiveOnPlaneOrUndirected(ms, o.container, mp) ||
      !ms.isContainerIncomplete(o.container, mp)
    ) {
      continue;
    }
    const horizontal = o.direction === Direction.LEFT || o.direction === Direction.RIGHT;
    for (const other of ms.groups()) {
      if (other === g) continue;
      const oo = orientationFor(other, o.container);
      if (oo == null || !isCompassDirection(oo.direction)) continue;
      const otherHorizontal =
        oo.direction === Direction.LEFT || oo.direction === Direction.RIGHT;
      if (horizontal !== otherHorizontal) {
        return true;
      }
    }
  }
  return false;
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
 * Perp directed scorers have no plane gate (legacy: only axis deferred).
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
    // Count a container live for leavers if active on this axis or still merging undirected leaves.
    const containers = ms.containersFor(g).map(
      (k) =>
        ms.isContainerLive(k, axis) || ms.isContainerLive(k, MergePlane.UNDIRECTED),
    );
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

const ANY_DIRECTED_LEAVERS_MASK = DirectedLinkManager.createMask(
  MergePlane.UNDIRECTED,
  false,
  false,
  Direction.UP,
  Direction.DOWN,
  Direction.LEFT,
  Direction.RIGHT,
);

/**
 * True when `g` still has a directed link to some group other than `partner`.
 * Used to defer unordered same-side glue (e.g. H left∪left) until cross-axis
 * chain work like A→X / Y→B is absorbed — otherwise A∪B vs chain yields opposite DLs.
 */
export function hasDirectedLeaverOutsidePartner(g: Group, partner: Group): boolean {
  for (const other of g.linkManager.subsetGroup(ANY_DIRECTED_LEAVERS_MASK)) {
    if (other !== partner) return true;
  }
  return false;
}

export function buddyHubNearestOk(
  alignedGroup: Group,
  alignedSide: Direction,
  group: Group,
  buddy: Group,
  mp: MergePlane,
  axis: boolean,
): boolean {
  const mask = DirectedLinkManager.createMask(mp, true, !axis, reverseDirection(alignedSide));
  const neighboursGroup = group.linkManager.subsetGroup(mask);
  const neighboursBuddy = buddy.linkManager.subsetGroup(mask);
  return (
    neighboursBuddy.length === neighboursGroup.length &&
    neighboursBuddy.includes(alignedGroup) &&
    neighboursGroup.includes(alignedGroup) &&
    sameNeighbours(neighboursGroup, neighboursBuddy)
  );
}

export function buddySharedLiveContainer(
  a: Group,
  b: Group,
  aligned: Group,
  ms: DirectedMergeState,
  alignedSide: Direction | null,
  axis: boolean,
  mp: MergePlane,
): boolean {
  const ac = new Set(ms.containersFor(a));
  const bc = new Set(ms.containersFor(b));
  const alignedc = ms.containersFor(aligned);
  for (const con of alignedc) {
    if (isLiveOnPlaneOrUndirected(ms, con, mp)) {
      const conInB = bc.has(con);
      const conInA = ac.has(con);
      if ((conInA || conInB) && axis) {
        const l = con.getLayout();
        if (!allowsBuddyMergeDirection(l, alignedSide)) {
          return false;
        }
      }
    }
  }
  for (const c1 of ac) {
    if (isLiveOnPlaneOrUndirected(ms, c1, mp) && bc.has(c1)) {
      return true;
    }
  }
  return false;
}

function allowsBuddyMergeDirection(l: Layout | null, alignedSide: Direction | null): boolean {
  if (l == null) return true;
  if (l === Layout.HORIZONTAL) {
    return alignedSide === Direction.LEFT || alignedSide === Direction.RIGHT || alignedSide == null;
  }
  if (l === Layout.VERTICAL) {
    return alignedSide === Direction.UP || alignedSide === Direction.DOWN || alignedSide == null;
  }
  return false;
}

/** Horizontal buddy geometry branch (U/D hub) for axis/perp. */
export function buddyHorizontalBranch(mp: MergePlane, axis: boolean): boolean {
  return (
    (mp === MergePlane.Y_FIRST_MERGE && axis) ||
    (mp === MergePlane.X_FIRST_MERGE && !axis) ||
    mp === MergePlane.UNDIRECTED
  );
}

/** Vertical buddy geometry branch (L/R hub) for axis/perp. */
export function buddyVerticalBranch(mp: MergePlane, axis: boolean): boolean {
  return (
    (mp === MergePlane.X_FIRST_MERGE && axis) ||
    (mp === MergePlane.Y_FIRST_MERGE && !axis) ||
    mp === MergePlane.UNDIRECTED
  );
}
