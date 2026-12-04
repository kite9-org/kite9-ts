import type { Kite9Log } from "../../../../../logging/Kite9Log.js";
import type { GroupLinkNode } from "../../GroupLinkNode.js";
import { AbstractLeafGroup } from "../../basic/group/AbstractLeafGroup.js";
import type { ContainerOrientation } from "../../basic/group/Group.js";
import type { DirectedMergeState } from "../merge/DirectedMergeState.js";
import { DirectedGroupAxis } from "./DirectedGroupAxis.js";
import { DirectedLinkManager } from "./DirectedLinkManager.js";

export class DirectedLeafGroup extends AbstractLeafGroup {
  readonly axis: DirectedGroupAxis;
  readonly linkManager: DirectedLinkManager;

  constructor(
    contained: GroupLinkNode,
    groupNumber: number,
    hc: number,
    log: Kite9Log,
    bs: DirectedMergeState,
    orientation: ContainerOrientation | null = null,
  ) {
    super(contained, groupNumber, hc, orientation);
    this.axis = new DirectedGroupAxis(log, this);
    this.linkManager = new DirectedLinkManager(bs, this);
  }
}
