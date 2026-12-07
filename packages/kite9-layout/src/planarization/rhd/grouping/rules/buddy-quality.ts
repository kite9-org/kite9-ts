import { Direction } from "@kite9/model";
import type { Group } from "../basic/group/Group.js";
import type { MergePlane } from "../directed/MergePlane.js";
import { DirectedLinkManager } from "../directed/group/DirectedLinkManager.js";

export enum BuddyType {
  PERFECT_BUDDY,
  HALF_BUDDY,
  NO,
}

/**
 * Whether two groups about to merge along one axis still have conflicting
 * nearest neighbours on that axis (something that should sit between them).
 *
 * @param horizontal true → inspect LEFT/RIGHT NNs; false → UP/DOWN
 */
export function areNearestNeighboursOrHaveNoNeighboursPerpendicular(
  group: Group,
  buddy: Group,
  horizontal: boolean,
  mp: MergePlane,
): BuddyType {
  const d1 = horizontal ? Direction.LEFT : Direction.UP;
  const d2 = horizontal ? Direction.RIGHT : Direction.DOWN;
  const maskd1 = DirectedLinkManager.createMask(mp, true, false, d1);
  const maskd2 = DirectedLinkManager.createMask(mp, true, false, d2);
  const nng1 = group.linkManager.subsetGroup(maskd1);
  const nng2 = group.linkManager.subsetGroup(maskd2);
  if (nng1.includes(buddy) || nng2.includes(buddy)) {
    return BuddyType.PERFECT_BUDDY;
  }
  const nnb1 = buddy.linkManager.subsetGroup(maskd1);
  const nnb2 = buddy.linkManager.subsetGroup(maskd2);
  if (nng2.length + nnb2.length === 0) {
    // no way these can be joined on the d2 side
    return BuddyType.PERFECT_BUDDY;
  }
  if (nng1.length + nnb1.length === 0) {
    // no way these could be joined on the d1 side
    return BuddyType.PERFECT_BUDDY;
  }
  if (sameNeighbours(nng1, nnb1)) {
    // since the neighbours are the same, they couldn't be joined to each other
    return BuddyType.PERFECT_BUDDY;
  }
  if (sameNeighbours(nng2, nnb2)) {
    // since the neighbours are the same, they couldn't be joined to each other
    return BuddyType.PERFECT_BUDDY;
  }
  return noCommonNeighbours(nng1, nnb2) || noCommonNeighbours(nng2, nnb1)
    ? BuddyType.HALF_BUDDY
    : BuddyType.NO;
}

function noCommonNeighbours(a: ReadonlyArray<Group>, b: ReadonlyArray<Group>): boolean {
  return !a.some((it) => b.includes(it));
}

export function sameNeighbours(a: ReadonlyArray<Group>, b: ReadonlyArray<Group>): boolean {
  return a.length === b.length && b.every((it) => a.includes(it));
}
