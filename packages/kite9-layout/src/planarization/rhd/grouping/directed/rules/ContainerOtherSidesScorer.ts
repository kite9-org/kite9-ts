import type { DirectedMergeScorer } from "../DirectedMergeScorer.js";
import type { DirectedMergeOption } from "../merge/DirectedMergeOption.js";
import type { DirectedMergeState } from "../merge/DirectedMergeState.js";
import { CONTAINER_PERP_SIDE } from "../merge/priorities.js";
import { isOtherSidesPair, pairHasLiveSameSidePartner } from "./predicates.js";

/**
 * Perpendicular-side assembly: up/down on X-first, left/right on Y-first,
 * joined to each other or to the axis group.
 */
export class ContainerOtherSidesScorer implements DirectedMergeScorer {
  minimumPossibleScore(): number {
    return CONTAINER_PERP_SIDE;
  }

  score(mo: DirectedMergeOption, ms: DirectedMergeState): number | null {
    const mp = mo.mergePlane();
    if (isOtherSidesPair(mo.mk.a, mo.mk.b, ms, mp) == null) return null;
    if (pairHasLiveSameSidePartner(mo.mk.a, mo.mk.b, ms, mp)) return null;
    return CONTAINER_PERP_SIDE;
  }
}
