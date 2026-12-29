import { reverseDirection } from "@kite9/model";
import type { DirectedMergeScorer } from "../DirectedMergeScorer.js";
import type { DirectedMergeOption } from "../merge/DirectedMergeOption.js";
import type { DirectedMergeState } from "../merge/DirectedMergeState.js";
import { MergePlane } from "../merge/MergePlane.js";
import { PERP_LINKED } from "../merge/priorities.js";
import {
  axisDirectedAcceptsLink,
  compatibleDirectedSubgroup,
  alreadyJoinedOnOtherPlane,
  eitherInLiveContainer,
  mutualDirectedNearest,
} from "./predicates.js";

/**
 * Stage 2: A and B share a cross-axis directed link (mutual nearest single,
 * or compatible multi). Either group may be the one in a live container.
 */
export class PerpLinkedScorer implements DirectedMergeScorer {
  minimumPossibleScore(): number {
    return PERP_LINKED;
  }

  score(mo: DirectedMergeOption, ms: DirectedMergeState): number | null {
    const a = mo.mk.a;
    const b = mo.mk.b;
    const mp = mo.mergePlane();
    if (!eitherInLiveContainer(a, b, ms, mp)) return null;
    if (alreadyJoinedOnOtherPlane(a, b, mp)) return null;

    const link = a.getLink(b);
    if (link == null || link.direction == null) return null;

    if (axisDirectedAcceptsLink(link.direction, mp) && mp !== MergePlane.UNDIRECTED) {
      return null;
    }
    const hit = mutualDirectedNearest(a, b, mp);
    if (hit == null) return null;
    if (hit.aGroups.length === 1 && hit.bGroups.length === 1) {
      return PERP_LINKED;
    }
    const rev = reverseDirection(hit.direction);
    const ok =
      compatibleDirectedSubgroup(a, hit.aGroups, mp, hit.direction) ||
      (rev != null && compatibleDirectedSubgroup(b, hit.bGroups, mp, rev));
    if (!ok) return null;
    return PERP_LINKED;
  }
}
