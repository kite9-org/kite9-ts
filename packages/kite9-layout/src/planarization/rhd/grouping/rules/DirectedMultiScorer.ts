import { reverseDirection, type Direction } from "@kite9/model";
import type { Group } from "../basic/group/Group.js";
import { AbstractRuleBasedGroupingStrategy } from "../directed/AbstractRuleBasedGroupingStrategy.js";
import type { MergeScorer } from "../directed/MergeScorer.js";
import type { MergePlane } from "../directed/MergePlane.js";
import type { DirectedMergeState } from "../directed/merge/DirectedMergeState.js";
import {
  axisDirectedAcceptsLink,
  compatibleDirectedSubgroup,
  hasOrthogonalLiveSides,
  isDirectedStubPartner,
  mutualDirectedNearest,
} from "./predicates.js";

/**
 * Mutual directed nearest neighbours that pass the compatible-subgroup check.
 * @param axis true → 20+mt; false → 50+mt
 */
export class DirectedMultiScorer implements MergeScorer {
  constructor(readonly axis: boolean) {}

  minimumPossibleScore(): number {
    return this.axis
      ? AbstractRuleBasedGroupingStrategy.AXIS_MULTI_NEIGHBOUR
      : AbstractRuleBasedGroupingStrategy.PERP_MULTI_NEIGHBOUR;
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
    const hit = mutualDirectedNearest(a, b, mp);
    if (hit == null) return null;
    if (this.axis && !axisDirectedAcceptsLink(hit.direction, mp)) return null;
    if (hasOrthogonalLiveSides(a, ms) || hasOrthogonalLiveSides(b, ms)) {
      const stubOk =
        isDirectedStubPartner(a, b, mp, ms) || isDirectedStubPartner(b, a, mp, ms);
      if (!stubOk) return null;
    }
    if (hit.aGroups.length === 1 && hit.bGroups.length === 1) return null;
    const rev = reverseDirection(hit.direction);
    const ok =
      compatibleDirectedSubgroup(a, hit.aGroups, mp, hit.direction) ||
      (rev != null && compatibleDirectedSubgroup(b, hit.bGroups, mp, rev));
    if (!ok) return null;
    const mt = ms.getContainerMergeType(a, b);
    if (this.axis) {
      return AbstractRuleBasedGroupingStrategy.AXIS_MULTI_NEIGHBOUR + mt.priorityAdjustment;
    }
    return AbstractRuleBasedGroupingStrategy.PERP_MULTI_NEIGHBOUR + mt.priorityAdjustment;
  }
}
