import type { DirectedMergeScorer } from "../DirectedMergeScorer.js";
import type { DirectedMergeOption } from "../merge/DirectedMergeOption.js";
import type { DirectedMergeState } from "../merge/DirectedMergeState.js";
import { CONTAINER_NEIGHBOUR } from "../merge/priorities.js";
import { isContentsPair, passesLeaversGate } from "./predicates.js";

/**
 * Residual unlinked body pairs that are not ordered: only while both groups
 * are body/contents. Side pairs do not score here.
 */
export class ContainerResidualScorer implements DirectedMergeScorer {
  minimumPossibleScore(): number {
    return CONTAINER_NEIGHBOUR;
  }

  score(mo: DirectedMergeOption, ms: DirectedMergeState): number | null {
    const a = mo.mk.a;
    const b = mo.mk.b;
    const mp = mo.mergePlane();
    if (a.getLink(b) != null) return null;
    if (isContentsPair(a, b, ms, mp) == null) return null;
    if (!passesLeaversGate(a, b, mp, ms)) return null;
    return CONTAINER_NEIGHBOUR;
  }
}
