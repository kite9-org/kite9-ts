import { Direction } from "@kite9/model";
import type { ContradictionHandler } from "../../../links/ContradictionHandler.js";
import type { LinkDetail } from "../../../links/LinkManager.js";
import {
  isBucketComplete,
  isCompassDirection,
  orientationFor,
} from "../../basic/group/container-orientation.js";
import type { Group } from "../../basic/group/Group.js";
import { BasicMergeState } from "../../basic/merge/BasicMergeState.js";
import { ContainerMergeType } from "../ContainerMergeType.js";
import { DirectedGroupAxis } from "../group/DirectedGroupAxis.js";
import { DirectedLinkManager } from "../group/DirectedLinkManager.js";

/**
 * Kotlin `ShapeIndex`: equal if the same group, or if the groups contain the same leaves; hashed
 * by the group's hash code. Represented as a string key combining both.
 */
function shapeIndex(g: Group): string {
  return `${g.hashCode()}|${g.leafList}`;
}

export class DirectedMergeState extends BasicMergeState {
  /** live groups based on a key of which leaf groups they contain */
  private readonly noDirectedMergeNeeded: Map<string, Group> = new Map();

  constructor(ch: ContradictionHandler, elements: number) {
    super(ch, elements);
  }

  protected override isLinkCounted(
    from: Group | null,
    to: Group | null,
    via: Group,
    ld: LinkDetail | null,
  ): boolean {
    if (DirectedGroupAxis.compatibleNeighbour(from!, via)) {
      return super.isLinkCounted(from, to, via, ld);
    } else {
      return false;
    }
  }

  getContainerMergeType(a: Group, b: Group): ContainerMergeType {
    const common = this.hasCommonLiveContainer(a, b);
    const increases = this.increasesContainers(a, b);
    if (common) {
      return increases
        ? ContainerMergeType.JOINING_EXTRA_CONTAINERS
        : ContainerMergeType.WITHIN_LIVE_CONTAINER;
    } else {
      return ContainerMergeType.NO_LIVE_CONTAINER;
    }
  }

  private hasCommonLiveContainer(a: Group, b: Group): boolean {
    const bcSet = new Set(this.containersFor(b));
    for (const container of this.containersFor(a)) {
      if (bcSet.has(container) && this.isContainerLive(container)) return true;
    }
    return false;
  }

  /**
   * If the resulting group is going to end up with more live containers than a or b individually,
   * return true.
   */
  increasesContainers(a: Group | null, b: Group | null): boolean {
    const ac = this.containersFor(a);
    const bc = this.containersFor(b);
    return hasDifferentContainers(ac, bc) && hasDifferentContainers(bc, ac);
  }

  /**
   * True when this plane has no remaining directed leavers and the group is not
   * still holding an unfinished compass side that should wait for ordinal work.
   * X∪Y NON-LAYOUT combine waits for both (see checkForCompleteAxisMerges).
   *
   * Size-2 directed pairs may still axis-combine with an unfinished side (needed
   * for fixtures like P20). Larger compounds that have absorbed a fractional
   * compass sibling must wait so hub ports can unify first (P40).
   */
  completedDirectionalMerge(combined: Group): boolean {
    const mp = DirectedGroupAxis.getState(combined);
    const mask = DirectedLinkManager.createMask(
      mp,
      false,
      false,
      Direction.UP,
      Direction.DOWN,
      Direction.LEFT,
      Direction.RIGHT,
    );
    if (combined.linkManager.subset(mask).length > 0) return false;
    return !this.hasUnfinishedCompassSideSibling(combined);
  }

  /** Unfinished compass bucket with another live group on the same container+side. */
  private hasUnfinishedCompassSideSibling(combined: Group): boolean {
    for (const o of combined.containerOrientations) {
      if (!isCompassDirection(o.direction) || isBucketComplete(o)) continue;
      if (!this.isContainerLive(o.container) || !this.isContainerIncomplete(o.container)) {
        continue;
      }
      for (const other of this.groups()) {
        if (other === combined) continue;
        const oo = orientationFor(other, o.container);
        if (oo != null && oo.direction === o.direction) return true;
      }
    }
    return false;
  }

  override removeLiveGroup(a: Group): void {
    super.removeLiveGroup(a);
    if (this.completedDirectionalMerge(a)) {
      const i = shapeIndex(a);
      const b = this.noDirectedMergeNeeded.get(i);
      if (b === a) {
        this.noDirectedMergeNeeded.delete(i);
      }
    }
  }

  getCompoundGroupWithSameContents(g: Group): Group | null {
    return this.noDirectedMergeNeeded.get(shapeIndex(g)) ?? null;
  }

  override addLiveGroup(group: Group): void {
    super.addLiveGroup(group);
    if (this.completedDirectionalMerge(group)) {
      const i = shapeIndex(group);
      const existing = this.noDirectedMergeNeeded.get(i);
      if (existing == null) {
        this.noDirectedMergeNeeded.set(i, group);
      }
    }
  }
}

function hasDifferentContainers(ac: readonly RectangularLike[], bc: readonly RectangularLike[]): boolean {
  const bcSet = new Set(bc);
  for (const container of ac) {
    if (!bcSet.has(container)) {
      return true;
    }
  }
  return false;
}

type RectangularLike = import("@kite9/model").Rectangular;
