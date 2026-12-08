import type { Direction } from "@kite9/model";
import type { Group } from "../basic/group/Group.js";
import { AbstractRuleBasedGroupingStrategy } from "../directed/AbstractRuleBasedGroupingStrategy.js";
import type { MergeScorer } from "../directed/MergeScorer.js";
import type { MergePlane } from "../directed/MergePlane.js";
import type { DirectedMergeState } from "../directed/merge/DirectedMergeState.js";
import {
  axisDirectedAcceptsLink,
  hasOrthogonalLiveSides,
  isDirectedStubPartner,
  mutualDirectedNearest,
} from "./predicates.js";

/**
 * Mutual directed nearest-neighbour singles.
 * @param axis true → score 0 when link accepted on plane; false → 30+mt (no plane gate)
 */
export class DirectedSingleScorer implements MergeScorer {
  constructor(readonly axis: boolean) {}

  minimumPossibleScore(): number {
    return this.axis
      ? AbstractRuleBasedGroupingStrategy.AXIS_SINGLE_NEIGHBOUR
      : AbstractRuleBasedGroupingStrategy.PERP_SINGLE_NEIGHBOUR;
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
    // Wait for L-shape completion before midchain attaches; still allow seed stubs (A–Av).
    if (hasOrthogonalLiveSides(a, ms) || hasOrthogonalLiveSides(b, ms)) {
      const stubOk =
        isDirectedStubPartner(a, b, mp, ms) || isDirectedStubPartner(b, a, mp, ms);
      if (!stubOk) return null;
    }
    if (hit.aGroups.length !== 1 || hit.bGroups.length !== 1) return null;
    if (this.axis) {
      return AbstractRuleBasedGroupingStrategy.AXIS_SINGLE_NEIGHBOUR;
    }
    const mt = ms.getContainerMergeType(a, b);
    return AbstractRuleBasedGroupingStrategy.PERP_SINGLE_NEIGHBOUR + mt.priorityAdjustment;
  }
}
