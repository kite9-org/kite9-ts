import { Direction } from "@kite9/model";
import type { Group } from "../../basic/group/Group.js";
import type { DirectedMergeScorer } from "../DirectedMergeScorer.js";
import type { DirectedMergeOption } from "../merge/DirectedMergeOption.js";
import type { MergePlane } from "../merge/MergePlane.js";
import type { DirectedMergeState } from "../merge/DirectedMergeState.js";
import { BuddyType, areNearestNeighboursOrHaveNoNeighboursPerpendicular } from "./buddy-quality.js";
import { AXIS_ALIGNED_UNSURE, PERP_ALIGNED_UNSURE } from "../merge/priorities.js";
import {
  buddyHorizontalBranch,
  buddyHubNearestOk,
  buddySharedLiveContainer,
  buddyVerticalBranch,
} from "./predicates.js";

/** Half (unsure) buddy merges toward a hub. */
export class BuddyHalfScorer implements DirectedMergeScorer {
  constructor(readonly axis: boolean) {}

  minimumPossibleScore(): number {
    return this.axis
      ? AXIS_ALIGNED_UNSURE
      : PERP_ALIGNED_UNSURE;
  }

  score(mo: DirectedMergeOption, ms: DirectedMergeState): number | null {
    const a = mo.mk.a;
    const b = mo.mk.b;
    const alignedGroup = mo.alignedGroup;
    const alignedSide = mo.alignedDirection;
    const mp = mo.resultingMergePlane;
    if (alignedGroup == null || alignedSide == null) return null;
    const bt = this.buddyType(a, b, ms, alignedGroup, alignedSide, mp);
    if (bt !== BuddyType.HALF_BUDDY) return null;
    const mt = ms.getContainerMergeType(a, b);
    return this.minimumPossibleScore() + mt.priorityAdjustment;
  }

  private buddyType(
    group: Group,
    buddy: Group,
    ms: DirectedMergeState,
    alignedGroup: Group,
    alignedSide: Direction,
    mp: MergePlane,
  ): BuddyType {
    if (buddyHorizontalBranch(mp, this.axis)) {
      if (
        (alignedSide === Direction.UP || alignedSide === Direction.DOWN) &&
        buddyHubNearestOk(alignedGroup, alignedSide, group, buddy, mp, this.axis) &&
        buddySharedLiveContainer(group, buddy, alignedGroup, ms, alignedSide, this.axis, mp)
      ) {
        return areNearestNeighboursOrHaveNoNeighboursPerpendicular(group, buddy, true, mp);
      }
    }
    if (buddyVerticalBranch(mp, this.axis)) {
      if (
        (alignedSide === Direction.LEFT || alignedSide === Direction.RIGHT) &&
        buddyHubNearestOk(alignedGroup, alignedSide, group, buddy, mp, this.axis) &&
        buddySharedLiveContainer(group, buddy, alignedGroup, ms, alignedSide, this.axis, mp)
      ) {
        return areNearestNeighboursOrHaveNoNeighboursPerpendicular(group, buddy, false, mp);
      }
    }
    return BuddyType.NO;
  }
}
