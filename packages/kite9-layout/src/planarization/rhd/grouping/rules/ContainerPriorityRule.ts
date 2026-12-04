import { Direction, reverseDirection } from "@kite9/model";
import type { Group } from "../basic/group/Group.js";
import type { BasicMergeState } from "../basic/merge/BasicMergeState.js";
import { AbstractRuleBasedGroupingStrategy } from "../directed/AbstractRuleBasedGroupingStrategy.js";
import type { MergePlane } from "../directed/MergePlane.js";
import { PriorityRule } from "../directed/PriorityRule.js";
import { DirectedLinkManager } from "../directed/group/DirectedLinkManager.js";
import type { DirectedMergeState } from "../directed/merge/DirectedMergeState.js";

export class ContainerPriorityRule implements PriorityRule {
  getMergePriority(
    a: Group,
    b: Group,
    ms: DirectedMergeState,
    alignedGroup: Group | null,
    alignedSide: Direction | null,
    axis: MergePlane,
    _horizontalMergesFirst: boolean,
  ): number {
    const aDirectedLeavers = this.hasDirectedLeaversInLiveContainer(a, axis, ms);
    const bDirectedLeavers = this.hasDirectedLeaversInLiveContainer(b, axis, ms);
    return !aDirectedLeavers || !bDirectedLeavers
      ? this.getPriority(a, b, alignedGroup, alignedSide, ms)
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
      // if any part of what we connect to is not in a live container, then we
      // can't merge with it yet
      const containers = [...ms.getContainersFor(g)!.keys()].map((k) => ms.isContainerLive(k));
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
    alignedSide: Direction | null,
    ms: DirectedMergeState,
  ): number {
    const mt = ms.getContainerMergeType(a, b);
    if (a.getLink(b) != null) {
      return AbstractRuleBasedGroupingStrategy.CONTAINER_LINKED + mt.priorityAdjustment;
    } else if (alignedGroup != null) {
      return AbstractRuleBasedGroupingStrategy.CONTAINER_ALIGNED + mt.priorityAdjustment;
    } else if (this.isDirectedPortPair(a, b, alignedSide)) {
      return AbstractRuleBasedGroupingStrategy.CONTAINER_ALIGNED + mt.priorityAdjustment;
    } else {
      return AbstractRuleBasedGroupingStrategy.CONTAINER_NEIGHBOUR + mt.priorityAdjustment;
    }
  }

  /**
   * Same-side chains, or 1:1 opposite from ContainerDirected (`alignedSide` set).
   * Ordinal neighbour opposite pairs keep `alignedSide=null` → neighbour priority.
   */
  private isDirectedPortPair(
    a: Group,
    b: Group,
    alignedSide: Direction | null,
  ): boolean {
    const oa = a.containerOrientation;
    const ob = b.containerOrientation;
    if (oa == null || ob == null) return false;
    if (oa.container !== ob.container) return false;
    const sa = oa.direction;
    const sb = ob.direction;
    if (sa == null || sb == null) return false;
    if (sa === sb) return true;
    return alignedSide != null && reverseDirection(sa) === sb;
  }
}
