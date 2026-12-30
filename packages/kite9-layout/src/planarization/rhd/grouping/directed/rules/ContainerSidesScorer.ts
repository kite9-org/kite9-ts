import type { DirectedMergeScorer } from "../DirectedMergeScorer.js";
import type { DirectedMergeOption } from "../merge/DirectedMergeOption.js";
import type { DirectedMergeState } from "../merge/DirectedMergeState.js";
import { CONTAINER_AXIS_SIDE } from "../merge/priorities.js";
import { isAxisSidesPair, pairHasLiveSameSidePartner } from "./predicates.js";

/**
 * Merge one construction-axis side to its content: left/right to body on
 * X-first, up/down to body on Y-first.
 */
export class ContainerSidesScorer implements DirectedMergeScorer {
  minimumPossibleScore(): number {
    return CONTAINER_AXIS_SIDE;
  }

  score(mo: DirectedMergeOption, ms: DirectedMergeState): number | null {
    const mp = mo.mergePlane();
    if (isAxisSidesPair(mo.mk.a, mo.mk.b, ms, mp) == null) return null;
    if (pairHasLiveSameSidePartner(mo.mk.a, mo.mk.b, ms, mp)) return null;
    return CONTAINER_AXIS_SIDE;
  }
}
