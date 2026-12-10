import { Direction } from "@kite9/model";
import type { Kite9Log } from "../../../../../logging/Kite9Log.js";
import { LogicException } from "../../../../../logging/LogicException.js";
import type { LinkDetail } from "../../../links/LinkManager.js";
import { AbstractCompoundGroup } from "../../basic/group/AbstractCompoundGroup.js";
import type { Group } from "../../basic/group/Group.js";
import { MergePlane } from "../merge/MergePlane.js";
import type { DirectedMergeState } from "../merge/DirectedMergeState.js";
import { DirectedGroupAxis } from "./DirectedGroupAxis.js";
import { DirectedLinkManager } from "./DirectedLinkManager.js";

/** Buddy hub side → merge plane when parents leave the axis soft-UNDIRECTED. */
function mergePlaneFromAlignedDirection(d: Direction | null): MergePlane | null {
  switch (d) {
    case Direction.UP:
    case Direction.DOWN:
      return MergePlane.Y_FIRST_MERGE;
    case Direction.LEFT:
    case Direction.RIGHT:
      return MergePlane.X_FIRST_MERGE;
    default:
      return null;
  }
}

/**
 * Resolve compound merge plane: override wins; else parents; soft UNDIRECTED
 * may take buddy hub side. Null from {@link DirectedGroupAxis.getMergePlane}
 * means the merge is not allowed.
 */
function resolveCompoundMergePlane(
  a: Group,
  b: Group,
  alignedDirection: Direction | null,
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
  return mergePlaneFromAlignedDirection(alignedDirection) ?? MergePlane.UNDIRECTED;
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
    alignedDirection: Direction | null,
    mergePriority: number | null = null,
    overrideMergePlane: MergePlane | null = null,
  ) {
    super(a, b, treatAsLeaf, groupNumber, size, hc, mergePriority);
    this.axis = this.buildCompoundAxis(a, b, alignedDirection, log, overrideMergePlane);
    this.linkManager = new DirectedLinkManager(bs, this);
    this.internalLinkA = this.fileLinks(a, b);
    this.internalLinkB = this.fileLinks(b, a);
  }

  private buildCompoundAxis(
    a: Group,
    b: Group,
    alignedDirection: Direction | null,
    log: Kite9Log,
    overrideMergePlane: MergePlane | null,
  ): DirectedGroupAxis {
    const used = new DirectedGroupAxis(log, this);
    used.state = resolveCompoundMergePlane(
      a,
      b,
      alignedDirection,
      overrideMergePlane,
    );
    return used;
  }

  override toString(): string {
    return `[${this.groupNumber}${this.a},${this.b}:${this.axis}]`;
  }
}
