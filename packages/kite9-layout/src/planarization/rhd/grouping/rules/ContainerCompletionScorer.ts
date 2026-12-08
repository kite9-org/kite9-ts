import type { Direction } from "@kite9/model";
import type { Group } from "../basic/group/Group.js";
import { AbstractRuleBasedGroupingStrategy } from "../directed/AbstractRuleBasedGroupingStrategy.js";
import type { MergeScorer } from "../directed/MergeScorer.js";
import type { MergePlane } from "../directed/MergePlane.js";
import type { DirectedMergeState } from "../directed/merge/DirectedMergeState.js";
import { completionPlaneAlong, isBucketCompleteCompletionPair } from "./predicates.js";

/**
 * Bucket-complete opposite/adjacent/cross-kind container completion.
 * @param axis true → along Completion plane map (0); false → cross incl. L-shape (30+mt)
 */
export class ContainerCompletionScorer implements MergeScorer {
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
    const hit = isBucketCompleteCompletionPair(a, b, ms);
    if (hit == null) return null;
    const along = completionPlaneAlong(hit.oaDir, hit.obDir, hit.container.getLayout(), mp);
    if (along == null || along !== this.axis) return null;
    if (this.axis) {
      return AbstractRuleBasedGroupingStrategy.AXIS_SINGLE_NEIGHBOUR;
    }
    const mt = ms.getContainerMergeType(a, b);
    return AbstractRuleBasedGroupingStrategy.PERP_SINGLE_NEIGHBOUR + mt.priorityAdjustment;
  }
}
