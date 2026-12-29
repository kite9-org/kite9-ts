import type { DirectedMergeScorer } from "../DirectedMergeScorer.js";
import type { DirectedMergeOption } from "../merge/DirectedMergeOption.js";
import type { DirectedMergeState } from "../merge/DirectedMergeState.js";
import { CONTAINER_UNDIRECTED } from "../merge/priorities.js";
import { passesLeaversGate, sharesLiveContainer } from "./predicates.js";

/**
 * Stage 3: A and B share an undirected link. Both groups must share a live
 * container, and the leavers gate must pass.
 */
export class ContainerUndirectedScorer implements DirectedMergeScorer {
  minimumPossibleScore(): number {
    return CONTAINER_UNDIRECTED;
  }

  score(mo: DirectedMergeOption, ms: DirectedMergeState): number | null {
    const a = mo.mk.a;
    const b = mo.mk.b;
    const mp = mo.mergePlane();
    if (!sharesLiveContainer(a, b, ms, mp)) return null;

    const link = a.getLink(b);
    if (link == null || link.direction != null) return null;
    if (!passesLeaversGate(a, b, mp, ms)) return null;
    return CONTAINER_UNDIRECTED;
  }
}
