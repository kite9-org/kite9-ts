import { reverseDirection } from "@kite9/model";
import type { DirectedMergeScorer } from "../DirectedMergeScorer.js";
import type { DirectedMergeOption } from "../merge/DirectedMergeOption.js";
import type { DirectedMergeState } from "../merge/DirectedMergeState.js";
import { MergePlane } from "../merge/MergePlane.js";
import { CONTAINER_LINKED } from "../merge/priorities.js";
import {
  axisDirectedAcceptsLink,
  compatibleDirectedSubgroup,
  mutualDirectedNearest,
  passesLeaversGate,
  sharesLiveContainer,
} from "./predicates.js";

/**
 * Stage 2: A and B share a link that is not a stage-1 layer merge —
 * cross-axis directed (mutual single, or compatible multi) or undirected.
 * Both groups must share a live container.
 */
export class ContainerLinkedScorer implements DirectedMergeScorer {
  minimumPossibleScore(): number {
    return CONTAINER_LINKED;
  }

  score(mo: DirectedMergeOption, ms: DirectedMergeState): number | null {
    const a = mo.mk.a;
    const b = mo.mk.b;
    const mp = mo.mergePlane();
    if (!sharesLiveContainer(a, b, ms, mp)) return null;

    const link = a.getLink(b);
    if (link == null) return null;

    if (link.direction == null) {
      if (!passesLeaversGate(a, b, mp, ms)) return null;
      return CONTAINER_LINKED;
    }

    if (axisDirectedAcceptsLink(link.direction, mp) && mp !== MergePlane.UNDIRECTED) {
      return null;
    }
    const hit = mutualDirectedNearest(a, b, mp);
    if (hit == null) return null;
    if (hit.aGroups.length === 1 && hit.bGroups.length === 1) {
      return CONTAINER_LINKED;
    }
    const rev = reverseDirection(hit.direction);
    const ok =
      compatibleDirectedSubgroup(a, hit.aGroups, mp, hit.direction) ||
      (rev != null && compatibleDirectedSubgroup(b, hit.bGroups, mp, rev));
    if (!ok) return null;
    return CONTAINER_LINKED;
  }
}
