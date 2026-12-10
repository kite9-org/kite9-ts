import type { DirectedMergeScorer } from "../DirectedMergeScorer.js";
import type { DirectedMergeOption } from "../merge/DirectedMergeOption.js";
import type { DirectedMergeState } from "../merge/DirectedMergeState.js";
import { completionPlaneAlong, isBucketCompleteCompletionPair } from "./predicates.js";
import { AXIS_SINGLE_NEIGHBOUR, PERP_SINGLE_NEIGHBOUR } from "../merge/priorities.js";

/**
 * Bucket-complete opposite/adjacent/cross-kind container completion.
 * @param axis true → along Completion plane map (0); false → cross incl. L-shape (30+mt)
 */
export class ContainerCompletionScorer implements DirectedMergeScorer {
  constructor(readonly axis: boolean) {}

  minimumPossibleScore(): number {
    return this.axis
      ? AXIS_SINGLE_NEIGHBOUR
      : PERP_SINGLE_NEIGHBOUR;
  }

  score(mo: DirectedMergeOption, ms: DirectedMergeState): number | null {
    const a = mo.mk.a;
    const b = mo.mk.b;
    const alignedGroup = mo.alignedGroup;
    const mp = mo.resultingMergePlane;
    if (alignedGroup != null) return null;
    const hit = isBucketCompleteCompletionPair(a, b, ms);
    if (hit == null) return null;
    const along = completionPlaneAlong(hit.oaDir, hit.obDir, hit.container.getLayout(), mp);
    if (along == null || along !== this.axis) return null;
    if (this.axis) {
      return AXIS_SINGLE_NEIGHBOUR;
    }
    const mt = ms.getContainerMergeType(a, b);
    return PERP_SINGLE_NEIGHBOUR + mt.priorityAdjustment;
  }
}
