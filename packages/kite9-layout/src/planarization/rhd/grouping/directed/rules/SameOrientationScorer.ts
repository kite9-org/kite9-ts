import { orientationFor } from "../../basic/group/container-orientation.js";
import type { DirectedMergeScorer } from "../DirectedMergeScorer.js";
import type { DirectedMergeOption } from "../merge/DirectedMergeOption.js";
import type { DirectedMergeState } from "../merge/DirectedMergeState.js";
import { isSameOrientationPair, orderedPlaneAlong } from "./predicates.js";
import {
  AXIS_ALIGNED,
  AXIS_SINGLE_NEIGHBOUR,
  PERP_ALIGNED,
  PERP_SINGLE_NEIGHBOUR,
} from "../merge/priorities.js";

/**
 * Same-orientation neighbours on a live incomplete container (ordered `|Δorder| === 1`
 * or unordered both-`order`-null side peers).
 * Ordered: axis 0 / perp 30+mt. Unordered (polarity free): axis aligned 10+mt / perp aligned 40+mt.
 */
export class SameOrientationScorer implements DirectedMergeScorer {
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
    const mp = mo.mergePlane();
    if (alignedGroup != null) return null;
    const hit = isSameOrientationPair(a, b, ms);
    if (hit == null) return null;
    const oa = orientationFor(a, hit.container);
    const ob = orientationFor(b, hit.container);
    const unordered = oa?.order == null && ob?.order == null;
    const along = orderedPlaneAlong(hit.direction, hit.container.getLayout(), mp);
    if (along == null || along !== this.axis) return null;
    const mt = ms.getContainerMergeType(a, b);
    if (unordered) {
      return this.axis
        ? AXIS_ALIGNED + mt.priorityAdjustment
        : PERP_ALIGNED + mt.priorityAdjustment;
    }
    if (this.axis) {
      return AXIS_SINGLE_NEIGHBOUR;
    }
    return PERP_SINGLE_NEIGHBOUR + mt.priorityAdjustment;
  }
}
