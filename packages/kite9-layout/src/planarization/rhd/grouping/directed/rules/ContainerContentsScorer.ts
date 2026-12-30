import { orientationFor } from "../../basic/group/container-orientation.js";
import type { DirectedMergeScorer } from "../DirectedMergeScorer.js";
import type { DirectedMergeOption } from "../merge/DirectedMergeOption.js";
import type { DirectedMergeState } from "../merge/DirectedMergeState.js";
import { CONTAINER_NEIGHBOUR } from "../merge/priorities.js";
import { isContentsPair, orderedBodyOnPlane, passesLeaversGate } from "./predicates.js";

/**
 * Unlinked body contents on a shared live container: ordered `"body"` peers
 * and unordered body hubs/bare leaves.
 */
export class ContainerContentsScorer implements DirectedMergeScorer {
  minimumPossibleScore(): number {
    return CONTAINER_NEIGHBOUR;
  }

  score(mo: DirectedMergeOption, ms: DirectedMergeState): number | null {
    const a = mo.mk.a;
    const b = mo.mk.b;
    const mp = mo.mergePlane();
    if (a.getLink(b) != null) return null;
    const container = isContentsPair(a, b, ms, mp);
    if (container == null) return null;
    if (!passesLeaversGate(a, b, mp, ms)) return null;
    const oa = orientationFor(a, container);
    const ob = orientationFor(b, container);
    if (oa != null && ob != null && oa.roles.length === 1 && oa.roles[0] === "body" && ob.roles.length === 1 && ob.roles[0] === "body") {
      if (
        oa.order != null &&
        ob.order != null &&
        Math.abs(oa.order - ob.order) !== 1
      ) {
        return null;
      }
      if (!orderedBodyOnPlane(container.getLayout(), mp) && oa.order != null) {
        return null;
      }
    }
    return CONTAINER_NEIGHBOUR;
  }
}
