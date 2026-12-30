import type { DirectedMergeScorer } from "../DirectedMergeScorer.js";
import type { DirectedMergeOption } from "../merge/DirectedMergeOption.js";
import type { DirectedMergeState } from "../merge/DirectedMergeState.js";
import { AXIS_CONTAINER_OPPOSITE_SIDES } from "../merge/priorities.js";
import { isAxisContainerOppositeSidesPair } from "./predicates.js";

/**
 * Opposite construction-axis sides of a live container with an empty body.
 * Spans one layer across the container.
 */
export class AxisContainerOppositeSidesScorer implements DirectedMergeScorer {
  minimumPossibleScore(): number {
    return AXIS_CONTAINER_OPPOSITE_SIDES;
  }

  score(mo: DirectedMergeOption, ms: DirectedMergeState): number | null {
    return isAxisContainerOppositeSidesPair(
      mo.mk.a,
      mo.mk.b,
      ms,
      mo.mergePlane(),
    ) == null
      ? null
      : AXIS_CONTAINER_OPPOSITE_SIDES;
  }
}
