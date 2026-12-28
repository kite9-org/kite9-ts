import type { DirectedMergeScorer } from "../DirectedMergeScorer.js";
import type { DirectedMergeOption } from "../merge/DirectedMergeOption.js";
import type { DirectedMergeState } from "../merge/DirectedMergeState.js";
import { AXIS_SINGLE_NEIGHBOUR } from "../merge/priorities.js";
import { axisDirectedAcceptsLink, mutualDirectedNearest } from "./predicates.js";

/**
 * Stage 1: mutual directed nearest-neighbour singles along the plane axis.
 */
export class DirectedSingleScorer implements DirectedMergeScorer {
  minimumPossibleScore(): number {
    return AXIS_SINGLE_NEIGHBOUR;
  }

  score(mo: DirectedMergeOption, _ms: DirectedMergeState): number | null {
    const a = mo.mk.a;
    const b = mo.mk.b;
    const mp = mo.mergePlane();
    const hit = mutualDirectedNearest(a, b, mp);
    if (hit == null) return null;
    if (!axisDirectedAcceptsLink(hit.direction, mp)) return null;
    if (hit.aGroups.length !== 1 || hit.bGroups.length !== 1) return null;
    return AXIS_SINGLE_NEIGHBOUR;
  }
}
