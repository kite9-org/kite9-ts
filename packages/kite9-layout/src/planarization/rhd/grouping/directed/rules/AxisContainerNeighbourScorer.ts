import type { DirectedMergeScorer } from "../DirectedMergeScorer.js";
import type { DirectedMergeOption } from "../merge/DirectedMergeOption.js";
import type { DirectedMergeState } from "../merge/DirectedMergeState.js";
import { AXIS_CONTAINER_NEIGHBOUR } from "../merge/priorities.js";
import { isAxisContainerNeighbourPair } from "./predicates.js";

/**
 * Edge nodes beside each other along the plane’s join axis. Fuses top/bottom
 * edges on X-first and left/right edges on Y-first into one layer.
 */
export class AxisContainerNeighbourScorer implements DirectedMergeScorer {
  minimumPossibleScore(): number {
    return AXIS_CONTAINER_NEIGHBOUR;
  }

  score(mo: DirectedMergeOption, ms: DirectedMergeState): number | null {
    return isAxisContainerNeighbourPair(mo.mk.a, mo.mk.b, ms, mo.mergePlane()) ==
      null
      ? null
      : AXIS_CONTAINER_NEIGHBOUR;
  }
}
