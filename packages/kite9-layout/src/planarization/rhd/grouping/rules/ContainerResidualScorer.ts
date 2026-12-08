import type { Direction } from "@kite9/model";
import type { Group } from "../basic/group/Group.js";
import { AbstractRuleBasedGroupingStrategy } from "../directed/AbstractRuleBasedGroupingStrategy.js";
import type { MergeScorer } from "../directed/MergeScorer.js";
import type { MergePlane } from "../directed/MergePlane.js";
import type { DirectedMergeState } from "../directed/merge/DirectedMergeState.js";
import { passesLeaversGate } from "./predicates.js";

/** Residual ordinal / unlinked in-container neighbour. */
export class ContainerResidualScorer implements MergeScorer {
  minimumPossibleScore(): number {
    return AbstractRuleBasedGroupingStrategy.CONTAINER_NEIGHBOUR;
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
    if (alignedGroup != null) return null;
    if (a.getLink(b) != null) return null;
    if (!passesLeaversGate(a, b, mp, ms)) return null;
    const mt = ms.getContainerMergeType(a, b);
    return AbstractRuleBasedGroupingStrategy.CONTAINER_NEIGHBOUR + mt.priorityAdjustment;
  }
}
