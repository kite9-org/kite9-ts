import { Direction, Layout } from "@kite9/model";
import {
  isCompassDirection,
  orientationFor,
  sharedIncompleteContainer,
} from "../basic/group/container-orientation.js";
import type { Group } from "../basic/group/Group.js";
import { AbstractRuleBasedGroupingStrategy } from "../directed/AbstractRuleBasedGroupingStrategy.js";
import { MergePlane } from "../directed/MergePlane.js";
import { PriorityRule } from "../directed/PriorityRule.js";
import type { DirectedMergeState } from "../directed/merge/DirectedMergeState.js";

/**
 * Consecutive same-orientation body/side pairs on a shared live incomplete container.
 * Scores AXIS/PERP single neighbour on the matching plane.
 */
export class OrderedContainerNeighbourPriorityRule implements PriorityRule {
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
    if (oa.direction !== ob.direction) return PriorityRule.UNDECIDED;
    if (oa.direction === "mixed") return PriorityRule.UNDECIDED;
    if (oa.order == null || ob.order == null) return PriorityRule.UNDECIDED;
    if (Math.abs(oa.order - ob.order) !== 1) return PriorityRule.UNDECIDED;

    if (oa.direction == null) return PriorityRule.UNDECIDED;
    const alongAxis = this.planeMatchesOrientation(
      oa.direction,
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

  /** true = along-axis for this rule's plane; false = cross-axis; null = no match. */
  private planeMatchesOrientation(
    direction: Direction | "body" | "mixed",
    containerLayout: Layout | null,
    mp: MergePlane,
  ): boolean | null {
    if (direction === "mixed") return null;
    if (direction === "body") {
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
    if (!isCompassDirection(direction)) return null;
    // L/R sides place vertically (Y-first); U/D sides place horizontally (X-first)
    if (direction === Direction.LEFT || direction === Direction.RIGHT) {
      return mp === MergePlane.Y_FIRST_MERGE;
    }
    return mp === MergePlane.X_FIRST_MERGE;
  }
}
