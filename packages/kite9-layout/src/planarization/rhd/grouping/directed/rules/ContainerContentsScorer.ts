import { orientationFor } from "../../basic/group/container-orientation.js";
import type { DirectedMergeScorer } from "../DirectedMergeScorer.js";
import type { DirectedMergeOption } from "../merge/DirectedMergeOption.js";
import type { DirectedMergeState } from "../merge/DirectedMergeState.js";
import { CONTAINER_CONTENTS } from "../merge/priorities.js";
import { isContentsPair, orderedBodyOnPlane, passesLeaversGate } from "./predicates.js";

/**
 * Unlinked body and residual inner contents on a shared live container:
 * ordered `"body"` peers, `direction: null` hubs/bare leaves, and mixed
 * residuals with no remaining compass side.
 */
export class ContainerContentsScorer implements DirectedMergeScorer {
  minimumPossibleScore(): number {
    return CONTAINER_CONTENTS;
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
    if (oa?.direction === "body" && ob?.direction === "body") {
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
    return CONTAINER_CONTENTS;
  }
}
