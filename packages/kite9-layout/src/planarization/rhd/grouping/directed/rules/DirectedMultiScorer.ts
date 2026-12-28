import { reverseDirection } from "@kite9/model";
import type { DirectedMergeScorer } from "../DirectedMergeScorer.js";
import type { DirectedMergeOption } from "../merge/DirectedMergeOption.js";
import type { DirectedMergeState } from "../merge/DirectedMergeState.js";
import { AXIS_MULTI_NEIGHBOUR } from "../merge/priorities.js";
import {
  axisDirectedAcceptsLink,
  compatibleDirectedSubgroup,
  mutualDirectedNearest,
} from "./predicates.js";

/**
 * Stage 1: compatible directed multi along the axis.
 */
export class DirectedMultiScorer implements DirectedMergeScorer {
  minimumPossibleScore(): number {
    return AXIS_MULTI_NEIGHBOUR;
  }

  score(mo: DirectedMergeOption, _ms: DirectedMergeState): number | null {
    const a = mo.mk.a;
    const b = mo.mk.b;
    const mp = mo.mergePlane();
    const hit = mutualDirectedNearest(a, b, mp);
    if (hit == null) return null;
    if (!axisDirectedAcceptsLink(hit.direction, mp)) return null;
    if (hit.aGroups.length === 1 && hit.bGroups.length === 1) return null;
    const rev = reverseDirection(hit.direction);
    const ok =
      compatibleDirectedSubgroup(a, hit.aGroups, mp, hit.direction) ||
      (rev != null && compatibleDirectedSubgroup(b, hit.bGroups, mp, rev));
    if (!ok) return null;
    return AXIS_MULTI_NEIGHBOUR;
  }
}
