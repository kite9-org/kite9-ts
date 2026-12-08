import type { Direction } from "@kite9/model";
import type { Group } from "../basic/group/Group.js";
import { AbstractRuleBasedGroupingStrategy } from "../directed/AbstractRuleBasedGroupingStrategy.js";
import type { MergeScorer } from "../directed/MergeScorer.js";
import type { MergePlane } from "../directed/MergePlane.js";
import type { DirectedMergeState } from "../directed/merge/DirectedMergeState.js";
import { passesLeaversGate } from "./predicates.js";

/** AlignedGroup set, no directed A↔B, leavers gate (fallback when buddy scorers miss). */
export class UndirectedAlignedScorer implements MergeScorer {
  minimumPossibleScore(): number {
    return AbstractRuleBasedGroupingStrategy.UNDIRECTED_ALIGNED;
  }

  score(
    a: Group,
    b: Group,
    ms: DirectedMergeState,
    alignedGroup: Group | null,
    _alignedSide: Direction | null,
    mp: MergePlane,
    _horizontalMergesFirst: boolean,
  ): number | null {
    if (alignedGroup == null) return null;
    const link = a.getLink(b);
    if (link != null && link.direction != null) return null;
    if (link != null && link.direction == null) return null; // undirected linked owns that
    if (!passesLeaversGate(a, b, mp, ms)) return null;
    const mt = ms.getContainerMergeType(a, b);
    return AbstractRuleBasedGroupingStrategy.UNDIRECTED_ALIGNED + mt.priorityAdjustment;
  }
}
