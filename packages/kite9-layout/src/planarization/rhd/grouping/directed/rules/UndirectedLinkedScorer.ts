import type { DirectedMergeScorer } from "../DirectedMergeScorer.js";
import type { DirectedMergeOption } from "../merge/DirectedMergeOption.js";
import type { DirectedMergeState } from "../merge/DirectedMergeState.js";
import { passesLeaversGate } from "./predicates.js";
import { UNDIRECTED_SINGLE_NEIGHBOUR } from "../merge/priorities.js";

/** Undirected A↔B link with leavers gate. */
export class UndirectedLinkedScorer implements DirectedMergeScorer {
  minimumPossibleScore(): number {
    return UNDIRECTED_SINGLE_NEIGHBOUR;
  }

  score(mo: DirectedMergeOption, ms: DirectedMergeState): number | null {
    const a = mo.mk.a;
    const b = mo.mk.b;
    const mp = mo.resultingMergePlane;
    const link = a.getLink(b);
    if (link == null || link.direction != null) return null;
    if (!passesLeaversGate(a, b, mp, ms)) return null;
    const mt = ms.getContainerMergeType(a, b);
    return UNDIRECTED_SINGLE_NEIGHBOUR + mt.priorityAdjustment;
  }
}
