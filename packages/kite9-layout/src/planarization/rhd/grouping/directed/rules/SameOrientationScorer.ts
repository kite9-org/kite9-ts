import type { DirectedMergeScorer } from "../DirectedMergeScorer.js";
import type { DirectedMergeOption } from "../merge/DirectedMergeOption.js";
import type { DirectedMergeState } from "../merge/DirectedMergeState.js";
import { isSameOrientationPair, orderedPlaneAlong } from "./predicates.js";
import { AXIS_SINGLE_NEIGHBOUR, PERP_SINGLE_NEIGHBOUR } from "../merge/priorities.js";

/**
 * Same-orientation neighbours on a live incomplete container (ordered `|Δorder| === 1`
 * or unordered both-`order`-null side peers).
 * @param axis true → along Ordered plane map (score 0); false → cross (30+mt)
 */
export class SameOrientationScorer implements DirectedMergeScorer {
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
    const hit = isSameOrientationPair(a, b, ms);
    if (hit == null) return null;
    const along = orderedPlaneAlong(hit.direction, hit.container.getLayout(), mp);
    if (along == null || along !== this.axis) return null;
    if (this.axis) {
      return AXIS_SINGLE_NEIGHBOUR;
    }
    const mt = ms.getContainerMergeType(a, b);
    return PERP_SINGLE_NEIGHBOUR + mt.priorityAdjustment;
  }
}
