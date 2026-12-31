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
      // UNDIRECTED → keep for Y; in XY mode already dual-listed on X+Y
      aType.state = MergePlane.Y_FIRST_MERGE;
      axisChanged(a);
      commitKeptLeafPlanes(ms, a, priorPlane, aType.state, MergePlane.X_FIRST_MERGE);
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
      commitKeptLeafPlanes(ms, a, priorPlane, aType.state, MergePlane.Y_FIRST_MERGE);
    }
  } else {
    // undirected / single axis merge
    setBothParents(cg, aType, a);
    absorbed = true;
  }
  if (absorbed) {
    ms.removeLiveGroup(a);
  } else {
    ms.addLiveGroup(a);
    // Kept group changed plane — re-check completeness on active planes only
    if (priorPlane !== aType.state) {
      for (const c of ms.containersFor(a)) {
        // Do not complete UNDIRECTED after XY switch (that was the B--dl2 promotion bug).
        if (priorPlane === MergePlane.UNDIRECTED && ms.getContainerMode(c) === "XY") {
          // skip prior undirected
        } else if (ms.getStateFor(c, priorPlane) != null) {
          if (isContainerComplete(host, c, ms, priorPlane)) {
            completeContainer(host, ms, c, priorPlane);
          }
        }
        if (ms.getStateFor(c, aType.state) != null) {
          if (isContainerComplete(host, c, ms, aType.state)) {
            completeContainer(host, ms, c, aType.state);
          }
        }
      }
    }
  }
}

/**
 * After joining a directed compound, keep the leaf on the other axis.
 * `dropPlane` is the compound's plane (remove membership there in XY dual-list).
 */
function commitKeptLeafPlanes(
  ms: DirectedMergeState,
  a: Group,
  priorPlane: MergePlane,
  keepPlane: MergePlane,
  dropPlane: MergePlane,
): void {
  for (const c of ms.containersFor(a)) {
    if (ms.getContainerMode(c) === "XY") {
      ms.removeGroupFromContainerPlane(a, c, dropPlane);
      const csi = ms.getStateFor(c, keepPlane);
      if (csi != null) {
        if (csi.done) ms.reopenContainerPlane(c, keepPlane);
        csi.contents.add(a);
        ms.refreshRoleBuckets(c, csi);
      }
    } else {
      ms.moveGroupPlane(a, c, priorPlane, keepPlane);
    }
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
