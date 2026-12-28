import type { DirectedMergeScorer } from "../DirectedMergeScorer.js";
import type { DirectedMergeOption } from "../merge/DirectedMergeOption.js";
import type { DirectedMergeState } from "../merge/DirectedMergeState.js";
import { CONTAINER_SAME_SIDE } from "../merge/priorities.js";
import { isSameSidePair } from "./predicates.js";

/**
 * Same compass side on a shared live container. Ordered `|Δorder|===1` and
 * unordered same-side peers share {@link CONTAINER_SAME_SIDE}.
 */
export class SameOrientationScorer implements DirectedMergeScorer {
  minimumPossibleScore(): number {
    return CONTAINER_SAME_SIDE;
  }

  score(mo: DirectedMergeOption, ms: DirectedMergeState): number | null {
    const hit = isSameSidePair(mo.mk.a, mo.mk.b, ms, mo.mergePlane());
    return hit == null ? null : CONTAINER_SAME_SIDE;
  }
}
