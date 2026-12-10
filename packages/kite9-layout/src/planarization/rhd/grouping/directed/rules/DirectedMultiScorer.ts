import { reverseDirection } from "@kite9/model";
import type { DirectedMergeScorer } from "../DirectedMergeScorer.js";
import type { DirectedMergeOption } from "../merge/DirectedMergeOption.js";
import type { DirectedMergeState } from "../merge/DirectedMergeState.js";
import { AXIS_MULTI_NEIGHBOUR, PERP_MULTI_NEIGHBOUR } from "../merge/priorities.js";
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
export class DirectedMultiScorer implements DirectedMergeScorer {
  constructor(readonly axis: boolean) {}

  minimumPossibleScore(): number {
    return this.axis
      ? AXIS_MULTI_NEIGHBOUR
      : PERP_MULTI_NEIGHBOUR;
  }

  score(mo: DirectedMergeOption, ms: DirectedMergeState): number | null {
    const a = mo.mk.a;
    const b = mo.mk.b;
    const alignedGroup = mo.alignedGroup;
    const mp = mo.resultingMergePlane;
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
      return AXIS_MULTI_NEIGHBOUR + mt.priorityAdjustment;
    }
    return PERP_MULTI_NEIGHBOUR + mt.priorityAdjustment;
  }
}
