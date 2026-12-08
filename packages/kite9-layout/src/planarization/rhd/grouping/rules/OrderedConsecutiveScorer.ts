import type { Direction } from "@kite9/model";
import type { Group } from "../basic/group/Group.js";
import { AbstractRuleBasedGroupingStrategy } from "../directed/AbstractRuleBasedGroupingStrategy.js";
import type { MergeScorer } from "../directed/MergeScorer.js";
import type { MergePlane } from "../directed/MergePlane.js";
import type { DirectedMergeState } from "../directed/merge/DirectedMergeState.js";
import { isConsecutiveSameOrientation, orderedPlaneAlong } from "./predicates.js";

/**
 * Consecutive same-orientation neighbours on a live incomplete container.
 * @param axis true → along Ordered plane map (score 0); false → cross (30+mt)
 */
export class OrderedConsecutiveScorer implements MergeScorer {
  constructor(readonly axis: boolean) {}

  minimumPossibleScore(): number {
    return this.axis
      ? AbstractRuleBasedGroupingStrategy.AXIS_SINGLE_NEIGHBOUR
      : AbstractRuleBasedGroupingStrategy.PERP_SINGLE_NEIGHBOUR;
  }

  score(
    a: Group,
    b: Group,
    ms: DirectedMergeState,
    alignedGroup: Group | null,
    _alignedSide: Direction | null,
    mp: MergePlane,
    _horizontalMergesFirst: boolean,
  ): number | null {
    if (alignedGroup != null) return null;
    const hit = isConsecutiveSameOrientation(a, b, ms);
    if (hit == null) return null;
    const along = orderedPlaneAlong(hit.direction, hit.container.getLayout(), mp);
    if (along == null || along !== this.axis) return null;
    if (this.axis) {
      return AbstractRuleBasedGroupingStrategy.AXIS_SINGLE_NEIGHBOUR;
    }
    const mt = ms.getContainerMergeType(a, b);
    return AbstractRuleBasedGroupingStrategy.PERP_SINGLE_NEIGHBOUR + mt.priorityAdjustment;
  }
}
