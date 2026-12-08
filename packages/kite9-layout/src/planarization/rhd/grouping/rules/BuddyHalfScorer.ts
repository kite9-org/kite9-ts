import { Direction } from "@kite9/model";
import type { Group } from "../basic/group/Group.js";
import { AbstractRuleBasedGroupingStrategy } from "../directed/AbstractRuleBasedGroupingStrategy.js";
import type { MergeScorer } from "../directed/MergeScorer.js";
import type { MergePlane } from "../directed/MergePlane.js";
import type { DirectedMergeState } from "../directed/merge/DirectedMergeState.js";
import { BuddyType, areNearestNeighboursOrHaveNoNeighboursPerpendicular } from "./buddy-quality.js";
import {
  buddyHorizontalBranch,
  buddyHubNearestOk,
  buddySharedLiveContainer,
  buddyVerticalBranch,
} from "./predicates.js";

/** Half (unsure) buddy merges toward a hub. */
export class BuddyHalfScorer implements MergeScorer {
  constructor(readonly axis: boolean) {}

  minimumPossibleScore(): number {
    return this.axis
      ? AbstractRuleBasedGroupingStrategy.AXIS_ALIGNED_UNSURE
      : AbstractRuleBasedGroupingStrategy.PERP_ALIGNED_UNSURE;
  }

  score(
    a: Group,
    b: Group,
    ms: DirectedMergeState,
    alignedGroup: Group | null,
    alignedSide: Direction | null,
    mp: MergePlane,
    _horizontalMergesFirst: boolean,
  ): number | null {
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
        buddySharedLiveContainer(group, buddy, alignedGroup, ms, alignedSide, this.axis)
      ) {
        return areNearestNeighboursOrHaveNoNeighboursPerpendicular(group, buddy, true, mp);
      }
    }
    if (buddyVerticalBranch(mp, this.axis)) {
      if (
        (alignedSide === Direction.LEFT || alignedSide === Direction.RIGHT) &&
        buddyHubNearestOk(alignedGroup, alignedSide, group, buddy, mp, this.axis) &&
        buddySharedLiveContainer(group, buddy, alignedGroup, ms, alignedSide, this.axis)
      ) {
        return areNearestNeighboursOrHaveNoNeighboursPerpendicular(group, buddy, false, mp);
      }
    }
    return BuddyType.NO;
  }
}
