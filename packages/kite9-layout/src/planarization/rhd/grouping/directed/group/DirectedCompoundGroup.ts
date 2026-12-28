import { Direction, Layout } from "@kite9/model";
import type { Kite9Log } from "../../../../../logging/Kite9Log.js";
import { LogicException } from "../../../../../logging/LogicException.js";
import type { LinkDetail } from "../../../links/LinkManager.js";
import { AbstractCompoundGroup } from "../../basic/group/AbstractCompoundGroup.js";
import {
  isCompassDirection,
  orientationFor,
} from "../../basic/group/container-orientation.js";
import type { Group } from "../../basic/group/Group.js";
import { MergePlane } from "../merge/MergePlane.js";
import type { DirectedMergeState } from "../merge/DirectedMergeState.js";
import { DirectedGroupAxis } from "./DirectedGroupAxis.js";
import { DirectedLinkManager } from "./DirectedLinkManager.js";

/**
 * When parents leave the axis soft-UNDIRECTED, commit from the live-container
 * role pair: L/R same-side stacks vertically (Y-first); U/D stacks horizontally
 * (X-first). Ordered body follows the container layout axis.
 */
function mergePlaneFromContainerRoles(a: Group, b: Group): MergePlane | null {
  for (const oa of a.containerOrientations) {
    const ob = orientationFor(b, oa.container);
    if (ob == null) continue;
    if (
      isCompassDirection(oa.direction) &&
      oa.direction === ob.direction
    ) {
      if (oa.direction === Direction.LEFT || oa.direction === Direction.RIGHT) {
        return MergePlane.Y_FIRST_MERGE;
      }
      return MergePlane.X_FIRST_MERGE;
    }
    if (oa.direction === "body" && ob.direction === "body") {
      const layout = oa.container.getLayout();
      if (
        layout === Layout.LEFT ||
        layout === Layout.RIGHT ||
        layout === Layout.HORIZONTAL
      ) {
        return MergePlane.X_FIRST_MERGE;
      }
      if (
        layout === Layout.UP ||
        layout === Layout.DOWN ||
        layout === Layout.VERTICAL
      ) {
        return MergePlane.Y_FIRST_MERGE;
      }
    }
  }
  return null;
}

/**
 * Resolve compound merge plane: override wins; else parents; soft UNDIRECTED
 * may take the container side / body layout axis. Null from
 * {@link DirectedGroupAxis.getMergePlane} means the merge is not allowed.
 */
function resolveCompoundMergePlane(
  a: Group,
  b: Group,
  overrideMergePlane: MergePlane | null,
): MergePlane {
  if (overrideMergePlane) {
    return overrideMergePlane;
  }
  const fromParents = DirectedGroupAxis.getMergePlane(a, b);
  if (fromParents == null) {
    throw new LogicException("Merge not allowed");
  }
  if (fromParents !== MergePlane.UNDIRECTED) {
    return fromParents;
  }
  return mergePlaneFromContainerRoles(a, b) ?? MergePlane.UNDIRECTED;
}

export class DirectedCompoundGroup extends AbstractCompoundGroup {
  readonly axis: DirectedGroupAxis;
  readonly linkManager: DirectedLinkManager;
  readonly internalLinkA: LinkDetail | null;
  readonly internalLinkB: LinkDetail | null;

  constructor(
    a: Group,
    b: Group,
    treatAsLeaf: boolean,
    groupNumber: number,
    size: number,
    hc: number,
    bs: DirectedMergeState,
    log: Kite9Log,
    mergePriority: number | null = null,
    overrideMergePlane: MergePlane | null = null,
  ) {
    super(a, b, treatAsLeaf, groupNumber, size, hc, mergePriority);
    this.axis = this.buildCompoundAxis(a, b, log, overrideMergePlane);
    this.linkManager = new DirectedLinkManager(bs, this);
    this.internalLinkA = this.fileLinks(a, b);
    this.internalLinkB = this.fileLinks(b, a);
  }

  private buildCompoundAxis(
    a: Group,
    b: Group,
    log: Kite9Log,
    overrideMergePlane: MergePlane | null,
  ): DirectedGroupAxis {
    const used = new DirectedGroupAxis(log, this);
    used.state = resolveCompoundMergePlane(a, b, overrideMergePlane);
    return used;
  }

  override toString(): string {
    return `[${this.groupNumber}${this.a},${this.b}:${this.axis}]`;
  }
}
