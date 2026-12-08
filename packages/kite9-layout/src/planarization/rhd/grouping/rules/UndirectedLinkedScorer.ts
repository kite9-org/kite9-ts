import type { Direction } from "@kite9/model";
import type { Group } from "../basic/group/Group.js";
import { AbstractRuleBasedGroupingStrategy } from "../directed/AbstractRuleBasedGroupingStrategy.js";
import type { MergeScorer } from "../directed/MergeScorer.js";
import type { MergePlane } from "../directed/MergePlane.js";
import type { DirectedMergeState } from "../directed/merge/DirectedMergeState.js";
import { passesLeaversGate } from "./predicates.js";

/** Undirected A↔B link with leavers gate. */
export class UndirectedLinkedScorer implements MergeScorer {
  minimumPossibleScore(): number {
    return AbstractRuleBasedGroupingStrategy.UNDIRECTED_SINGLE_NEIGHBOUR;
  }

  score(
    a: Group,
    b: Group,
    ms: DirectedMergeState,
    _alignedGroup: Group | null,
    _alignedSide: Direction | null,
    mp: MergePlane,
    _horizontalMergesFirst: boolean,
  ): number | null {
    const link = a.getLink(b);
    if (link == null || link.direction != null) return null;
    if (!passesLeaversGate(a, b, mp, ms)) return null;
    const mt = ms.getContainerMergeType(a, b);
    return AbstractRuleBasedGroupingStrategy.UNDIRECTED_SINGLE_NEIGHBOUR + mt.priorityAdjustment;
  }
}
