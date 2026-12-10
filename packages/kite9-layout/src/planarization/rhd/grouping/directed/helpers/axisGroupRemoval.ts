import type { CompoundGroup } from "../../basic/group/CompoundGroup.js";
import type { Group } from "../../basic/group/Group.js";
import { DirectedGroupAxis } from "../group/DirectedGroupAxis.js";
import type { DirectedMergeState } from "../merge/DirectedMergeState.js";
import { MergePlane } from "../merge/MergePlane.js";
import {
  completeContainer,
  isContainerComplete,
  type ContainerLifecycleHost,
} from "./containerLifecycle.js";

/**
 * When a merge option creates a horizontal or vertical combined group, then
 * the underlying groups are not removed necessarily - they are kept around
 * so that they can be merged in the other direction.
 */
export function removeOldGroups(
  host: ContainerLifecycleHost,
  ms: DirectedMergeState,
  combined: CompoundGroup,
): void {
  checkRemoveGroup(host, combined.a, combined, ms);
  checkRemoveGroup(host, combined.b, combined, ms);
}

function checkRemoveGroup(
  host: ContainerLifecycleHost,
  a: Group,
  cg: CompoundGroup,
  ms: DirectedMergeState,
): void {
  const aType = DirectedGroupAxis.getType(a);
  const cgType = DirectedGroupAxis.getType(cg);
  const priorPlane = aType.state;
  let absorbed = false;
  if (cgType.state === MergePlane.X_FIRST_MERGE) {
    aType.vertParentGroup = cg;
    a.addParent(cg);
    if (aType.state === MergePlane.X_FIRST_MERGE || aType.state === MergePlane.Y_FIRST_MERGE) {
      absorbed = true;
      if (aType.horizParentGroup == null) {
        aType.horizParentGroup = cg;
        a.addParent(cg);
      }
    } else {
      aType.state = MergePlane.Y_FIRST_MERGE;
      axisChanged(a);
      moveGroupPlanes(ms, a, priorPlane, aType.state);
    }
  } else if (cgType.state === MergePlane.Y_FIRST_MERGE) {
    aType.horizParentGroup = cg;
    a.addParent(cg);
    if (aType.state === MergePlane.X_FIRST_MERGE || aType.state === MergePlane.Y_FIRST_MERGE) {
      absorbed = true;
      if (aType.vertParentGroup == null) {
        aType.vertParentGroup = cg;
        a.addParent(cg);
      }
    } else {
      aType.state = MergePlane.X_FIRST_MERGE;
      axisChanged(a);
      moveGroupPlanes(ms, a, priorPlane, aType.state);
    }
  } else {
    // undirected / single axis merge
    setBothParents(cg, aType, a);
    absorbed = true;
  }
  if (absorbed) {
    ms.removeLiveGroup(a);
  } else {
    // group is being kept, so we need to make sure it's in the group
    // lists
    ms.addLiveGroup(a);
    // kept group may have changed plane — re-check completeness on both planes
    if (priorPlane !== aType.state) {
      for (const c of ms.containersFor(a)) {
        if (isContainerComplete(host, c, ms, priorPlane)) {
          completeContainer(host, ms, c, priorPlane);
        }
        if (isContainerComplete(host, c, ms, aType.state)) {
          completeContainer(host, ms, c, aType.state);
        }
      }
    }
  }
}

function moveGroupPlanes(
  ms: DirectedMergeState,
  a: Group,
  from: MergePlane,
  to: MergePlane,
): void {
  for (const c of ms.containersFor(a)) {
    ms.moveGroupPlane(a, c, from, to);
  }
}

function setBothParents(
  cg: CompoundGroup,
  aType: DirectedGroupAxis,
  a: Group,
): void {
  aType.horizParentGroup = cg;
  aType.vertParentGroup = cg;
  a.addParent(cg);
}

function axisChanged(a: Group): void {
  a.linkManager.notifyAxisChange();
}
