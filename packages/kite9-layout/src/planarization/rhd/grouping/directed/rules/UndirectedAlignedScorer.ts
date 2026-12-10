import type { DirectedMergeScorer } from "../DirectedMergeScorer.js";
import type { DirectedMergeOption } from "../merge/DirectedMergeOption.js";
import type { DirectedMergeState } from "../merge/DirectedMergeState.js";
import { passesLeaversGate } from "./predicates.js";
import { UNDIRECTED_ALIGNED } from "../merge/priorities.js";

/** AlignedGroup set, no directed A↔B, leavers gate (fallback when buddy scorers miss). */
export class UndirectedAlignedScorer implements DirectedMergeScorer {
  minimumPossibleScore(): number {
    return UNDIRECTED_ALIGNED;
  }

  score(mo: DirectedMergeOption, ms: DirectedMergeState): number | null {
    const a = mo.mk.a;
    const b = mo.mk.b;
    const alignedGroup = mo.alignedGroup;
    const mp = mo.resultingMergePlane;
    if (alignedGroup == null) return null;
    const link = a.getLink(b);
    if (link != null && link.direction != null) return null;
    if (link != null && link.direction == null) return null; // undirected linked owns that
    if (!passesLeaversGate(a, b, mp, ms)) return null;
    const mt = ms.getContainerMergeType(a, b);
    return UNDIRECTED_ALIGNED + mt.priorityAdjustment;
  }
}
