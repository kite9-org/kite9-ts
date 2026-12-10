import type { DirectedMergeScorer } from "../DirectedMergeScorer.js";
import type { DirectedMergeOption } from "../merge/DirectedMergeOption.js";
import type { DirectedMergeState } from "../merge/DirectedMergeState.js";
import { passesLeaversGate } from "./predicates.js";
import { CONTAINER_NEIGHBOUR } from "../merge/priorities.js";

/** Residual ordinal / unlinked in-container neighbour. */
export class ContainerResidualScorer implements DirectedMergeScorer {
  minimumPossibleScore(): number {
    return CONTAINER_NEIGHBOUR;
  }

  score(mo: DirectedMergeOption, ms: DirectedMergeState): number | null {
    const a = mo.mk.a;
    const b = mo.mk.b;
    const alignedGroup = mo.alignedGroup;
    const mp = mo.resultingMergePlane;
    if (alignedGroup != null) return null;
    if (a.getLink(b) != null) return null;
    if (!passesLeaversGate(a, b, mp, ms)) return null;
    const mt = ms.getContainerMergeType(a, b);
    return CONTAINER_NEIGHBOUR + mt.priorityAdjustment;
  }
}
