import { Direction } from "@kite9/model";
import type { Group } from "../basic/group/Group.js";
import type { BasicMergeState } from "../basic/merge/BasicMergeState.js";
import { AbstractRuleBasedGroupingStrategy } from "../directed/AbstractRuleBasedGroupingStrategy.js";
import type { MergePlane } from "../directed/MergePlane.js";
import { PriorityRule } from "../directed/PriorityRule.js";
import { DirectedLinkManager } from "../directed/group/DirectedLinkManager.js";
import type { DirectedMergeState } from "../directed/merge/DirectedMergeState.js";

/**
 * Residual in-container scoring: undirected linked/aligned/multi, else CONTAINER_NEIGHBOUR.
 * Ordered consecutives / bucket-complete opposite+cross-kind pairs are scored by
 * OrderedContainerNeighbourPriorityRule / ContainerCompletionPriorityRule.
 */
export class ContainerPriorityRule implements PriorityRule {
  getMergePriority(
    a: Group,
    b: Group,
    ms: DirectedMergeState,
    alignedGroup: Group | null,
    _alignedSide: Direction | null,
    axis: MergePlane,
    _horizontalMergesFirst: boolean,
  ): number {
    const aDirectedLeavers = this.hasDirectedLeaversInLiveContainer(a, axis, ms);
    const bDirectedLeavers = this.hasDirectedLeaversInLiveContainer(b, axis, ms);
    return !aDirectedLeavers || !bDirectedLeavers
      ? this.getPriority(a, b, alignedGroup, ms)
      : PriorityRule.UNDECIDED;
  }

  private hasDirectedLeaversInLiveContainer(a: Group, axis: MergePlane, ms: BasicMergeState): boolean {
    const mask = DirectedLinkManager.createMask(
      axis,
      true,
      true,
      Direction.UP,
      Direction.DOWN,
      Direction.LEFT,
      Direction.RIGHT,
    );

    const groupInLiveContainer = (g: Group): boolean => {
      const containers = ms.containersFor(g).map((k) => ms.isContainerLive(k));
      return !containers.includes(false);
    };

    const inContainerLeavers = a.linkManager.subsetGroup(mask);
    const inLiveContainerLeavers = inContainerLeavers.filter((it) => groupInLiveContainer(it));
    return inLiveContainerLeavers.length > 0;
  }

  private getPriority(
    a: Group,
    b: Group,
    alignedGroup: Group | null,
    ms: DirectedMergeState,
  ): number {
    const mt = ms.getContainerMergeType(a, b);
    const link = a.getLink(b);
    if (link != null && link.direction == null) {
      // undirected in-container link
      return AbstractRuleBasedGroupingStrategy.UNDIRECTED_SINGLE_NEIGHBOUR + mt.priorityAdjustment;
    }
    if (alignedGroup != null) {
      return AbstractRuleBasedGroupingStrategy.UNDIRECTED_ALIGNED + mt.priorityAdjustment;
    }
    return AbstractRuleBasedGroupingStrategy.CONTAINER_NEIGHBOUR + mt.priorityAdjustment;
  }
}
