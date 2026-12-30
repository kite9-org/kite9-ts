import type { DirectedMergeScorer } from "../DirectedMergeScorer.js";
import type { DirectedMergeOption } from "../merge/DirectedMergeOption.js";
import type { DirectedMergeState } from "../merge/DirectedMergeState.js";
import { CONTAINER_PERP_SIDE } from "../merge/priorities.js";
import { isOtherSidesPair, isSideCompleteOnContainer } from "./predicates.js";

/**
 * Perpendicular-side assembly: up/down on X-first, left/right on Y-first,
 * joined to each other or to the axis group. Scores only when both ends
 * have gathered all of their directed leavers on the shared live container.
 */
export class ContainerOtherSidesScorer implements DirectedMergeScorer {
  minimumPossibleScore(): number {
    return CONTAINER_PERP_SIDE;
  }

  score(mo: DirectedMergeOption, ms: DirectedMergeState): number | null {
    const mp = mo.mergePlane();
    const container = isOtherSidesPair(mo.mk.a, mo.mk.b, ms, mp);
    if (container == null) return null;
    if (
      !isSideCompleteOnContainer(mo.mk.a, container, ms, mp) ||
      !isSideCompleteOnContainer(mo.mk.b, container, ms, mp)
    ) {
      return null;
    }
    return CONTAINER_PERP_SIDE;
  }
}
