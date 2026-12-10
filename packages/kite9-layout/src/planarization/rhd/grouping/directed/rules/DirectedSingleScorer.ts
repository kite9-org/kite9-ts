import type { DirectedMergeScorer } from "../DirectedMergeScorer.js";
import type { DirectedMergeOption } from "../merge/DirectedMergeOption.js";
import type { DirectedMergeState } from "../merge/DirectedMergeState.js";
import { AXIS_SINGLE_NEIGHBOUR, PERP_SINGLE_NEIGHBOUR } from "../merge/priorities.js";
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
export class DirectedSingleScorer implements DirectedMergeScorer {
  constructor(readonly axis: boolean) {}

  minimumPossibleScore(): number {
    return this.axis
      ? AXIS_SINGLE_NEIGHBOUR
      : PERP_SINGLE_NEIGHBOUR;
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
    if (hit.aGroups.length !== 1 || hit.bGroups.length !== 1) return null;
    // Axis P0: mutual nearest only — no in-container restriction or score adjustment
    // (PRIORITISATION.md). Perp still waits on L-shape / allows seed stubs.
    if (!this.axis) {
      if (hasOrthogonalLiveSides(a, ms) || hasOrthogonalLiveSides(b, ms)) {
        const stubOk =
          isDirectedStubPartner(a, b, mp, ms) || isDirectedStubPartner(b, a, mp, ms);
        if (!stubOk) return null;
      }
      const mt = ms.getContainerMergeType(a, b);
      return PERP_SINGLE_NEIGHBOUR + mt.priorityAdjustment;
    }
    return AXIS_SINGLE_NEIGHBOUR;
  }
}
