import type { DirectedMergeScorer } from "../DirectedMergeScorer.js";
import type { DirectedMergeOption } from "../merge/DirectedMergeOption.js";
import type { DirectedMergeState } from "../merge/DirectedMergeState.js";
import {
  CONTAINER_SIDE_PERFECT,
  CONTAINER_SIDE_PERP_LINKS,
} from "../merge/priorities.js";
import { hasExternalPerpLinkedGroup, isContainerSidePair } from "./predicates.js";

/**
 * Same construction-axis side on a shared live container. Ordered
 * `|Δorder|===1` and unordered peers share {@link CONTAINER_SIDE_PERFECT},
 * unless a live group outside the pair occupies a perpendicular side of a
 * container of either side.
 */
export class SameOrientationScorer implements DirectedMergeScorer {
  minimumPossibleScore(): number {
    return CONTAINER_SIDE_PERFECT;
  }

  score(mo: DirectedMergeOption, ms: DirectedMergeState): number | null {
    const mp = mo.mergePlane();
    const hit = isContainerSidePair(mo.mk.a, mo.mk.b, ms, mp);
    if (hit == null) return null;
    return hasExternalPerpLinkedGroup(mo.mk.a, mo.mk.b, ms, mp)
      ? CONTAINER_SIDE_PERP_LINKS
      : CONTAINER_SIDE_PERFECT;
  }
}
