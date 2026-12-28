import type { DirectedMergeScorer } from "../DirectedMergeScorer.js";
import type { DirectedMergeOption } from "../merge/DirectedMergeOption.js";
import type { DirectedMergeState } from "../merge/DirectedMergeState.js";
import { CONTAINER_SIDES } from "../merge/priorities.js";
import { isSidesPair } from "./predicates.js";

/**
 * Last container score: assemble the finished body with the sides, and join
 * sides to each other.
 */
export class ContainerSidesScorer implements DirectedMergeScorer {
  minimumPossibleScore(): number {
    return CONTAINER_SIDES;
  }

  score(mo: DirectedMergeOption, ms: DirectedMergeState): number | null {
    return isSidesPair(mo.mk.a, mo.mk.b, ms, mo.mergePlane()) == null
      ? null
      : CONTAINER_SIDES;
  }
}
