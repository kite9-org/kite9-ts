import type { Rectangular } from "@kite9/model";
import {
  isCompassDirection,
  orientationFor,
} from "../../basic/group/container-orientation.js";
import type { Group } from "../../basic/group/Group.js";
import type { DirectedMergeScorer } from "../DirectedMergeScorer.js";
import type { DirectedMergeOption } from "../merge/DirectedMergeOption.js";
import type { DirectedMergeState } from "../merge/DirectedMergeState.js";
import type { MergePlane } from "../merge/MergePlane.js";
import {
  CONTAINER_PERP_SIDE,
  CONTAINER_PERP_SIDE_MODIFIER,
} from "../priorities.js";
import { isOtherSidesPair, isSideCompleteOnContainer } from "./predicates.js";

/**
 * Perpendicular-side assembly: up/down on X-first, left/right on Y-first,
 * joined to each other or to the axis group. Scores only when both ends
 * have gathered all of their directed leavers on the shared live container.
 * The score is {@link CONTAINER_PERP_SIDE} plus one
 * {@link CONTAINER_PERP_SIDE_MODIFIER} weight for each compass role of
 * either group on every shared live container.
 */
export class ContainerOtherSidesScorer implements DirectedMergeScorer {
  minimumPossibleScore(): number {
    return CONTAINER_PERP_SIDE;
  }

  score(mo: DirectedMergeOption, ms: DirectedMergeState): number | null {
    const mp = mo.mergePlane();
    const container = isOtherSidesPair(mo.mk.a, mo.mk.b, ms, mp);
    if (container == null) return null;
    if (
      !isSideCompleteOnContainer(mo.mk.a, container, ms, mp) ||
      !isSideCompleteOnContainer(mo.mk.b, container, ms, mp)
    ) {
      return null;
    }
    return CONTAINER_PERP_SIDE + perpSideModifier(mo.mk.a, mo.mk.b, ms, mp);
  }
}

function perpSideModifier(
  a: Group,
  b: Group,
  ms: DirectedMergeState,
  mp: MergePlane,
): number {
  let modifier = 0;
  for (const container of ms.getCommonLiveContainers(a, b, mp)) {
    modifier += groupRoleModifier(a, container);
    modifier += groupRoleModifier(b, container);
  }
  return modifier;
}

function groupRoleModifier(g: Group, container: Rectangular): number {
  const orientation = orientationFor(g, container);
  if (orientation == null) return 0;
  let modifier = 0;
  for (const role of orientation.roles) {
    if (!isCompassDirection(role)) continue;
    modifier += CONTAINER_PERP_SIDE_MODIFIER[role];
  }
  return modifier;
}
