import { Direction, Layout } from "@kite9/model";
import {
  canCompletePair,
  canOppositeSides,
  isBucketComplete,
  isCompassDirection,
  orientationFor,
  sharedIncompleteContainer,
} from "../basic/group/container-orientation.js";
import type { ContainerOrientationDirection, Group } from "../basic/group/Group.js";
import { AbstractRuleBasedGroupingStrategy } from "../directed/AbstractRuleBasedGroupingStrategy.js";
import { MergePlane } from "../directed/MergePlane.js";
import { PriorityRule } from "../directed/PriorityRule.js";
import type { DirectedMergeState } from "../directed/merge/DirectedMergeState.js";

/**
 * Bucket-complete container completion: opposite compass sides or cross-kind
 * (side ↔ body ↔ null). Scores AXIS/PERP single neighbour on the matching plane.
 *
 * Opposite L/R cuts horizontally (X-first along-axis); opposite U/D cuts vertically
 * (Y-first). That differs from same-side consecutive ports (L/R → Y-first).
 */
export class ContainerCompletionPriorityRule implements PriorityRule {
  constructor(readonly axis: boolean) {}

  getMergePriority(
    a: Group,
    b: Group,
    ms: DirectedMergeState,
    alignedGroup: Group | null,
    _alignedSide: Direction | null,
    mp: MergePlane,
    _horizontalMergesFirst: boolean,
  ): number {
    if (alignedGroup != null) {
      return PriorityRule.UNDECIDED;
    }

    const shared = sharedIncompleteContainer(a, b);
    if (shared == null || !ms.isContainerLive(shared.container)) {
      return PriorityRule.UNDECIDED;
    }
    const oa = orientationFor(a, shared.container)!;
    const ob = orientationFor(b, shared.container)!;
    if (oa.direction === "mixed" || ob.direction === "mixed") {
      return PriorityRule.UNDECIDED;
    }
    if (!isBucketComplete(oa) || !isBucketComplete(ob)) {
      return PriorityRule.UNDECIDED;
    }
    if (!canCompletePair(oa.direction, ob.direction)) {
      return PriorityRule.UNDECIDED;
    }

    const alongAxis = this.planeMatchesCompletion(
      oa.direction,
      ob.direction,
      shared.container.getLayout(),
      mp,
    );
    if (alongAxis == null) return PriorityRule.UNDECIDED;
    if (alongAxis !== this.axis) return PriorityRule.UNDECIDED;

    const mt = ms.getContainerMergeType(a, b);
    return this.axis
      ? AbstractRuleBasedGroupingStrategy.AXIS_SINGLE_NEIGHBOUR
      : AbstractRuleBasedGroupingStrategy.PERP_SINGLE_NEIGHBOUR + mt.priorityAdjustment;
  }

  /**
   * true = along-axis for this rule; false = cross-axis; null = no match.
   * Opposite/cross-kind with a side: plane follows the side normal (L/R → X, U/D → Y).
   * Body↔null: body layout axis.
   */
  private planeMatchesCompletion(
    a: ContainerOrientationDirection,
    b: ContainerOrientationDirection,
    containerLayout: Layout | null,
    mp: MergePlane,
  ): boolean | null {
    if (canOppositeSides(a, b) || isCompassDirection(a) || isCompassDirection(b)) {
      const compass = isCompassDirection(a) ? a : (b as Direction);
      // Side normal: L/R horizontal → X-first; U/D vertical → Y-first
      if (compass === Direction.LEFT || compass === Direction.RIGHT) {
        return mp === MergePlane.X_FIRST_MERGE;
      }
      return mp === MergePlane.Y_FIRST_MERGE;
    }
    if (a === "body" || b === "body") {
      const horiz =
        containerLayout === Layout.LEFT ||
        containerLayout === Layout.RIGHT ||
        containerLayout === Layout.HORIZONTAL;
      const vert =
        containerLayout === Layout.UP ||
        containerLayout === Layout.DOWN ||
        containerLayout === Layout.VERTICAL;
      if (horiz) return mp === MergePlane.X_FIRST_MERGE;
      if (vert) return mp === MergePlane.Y_FIRST_MERGE;
      return null;
    }
    return null;
  }
}
