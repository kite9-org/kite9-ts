import type { Rectangular } from "@kite9/model";
import type { Kite9Log } from "../../../../../logging/Kite9Log.js";
import type { CompoundGroup } from "../../basic/group/CompoundGroup.js";
import {
  mergeOrientations,
  orientationFor,
  replaceOrientation,
  withOrientation,
} from "../../basic/group/container-orientation.js";
import type { Group } from "../../basic/group/Group.js";
import type { LeafGroup } from "../../basic/group/LeafGroup.js";
import { DirectedGroupAxis } from "../group/DirectedGroupAxis.js";
import type { DirectedMergeState } from "../merge/DirectedMergeState.js";
import { MergePlane } from "../merge/MergePlane.js";

/** Hooks the strategy (and Generator overrides) provide to container lifecycle helpers. */
export interface ContainerLifecycleHost {
  log: Kite9Log;
  groupChangedContainer(ms: DirectedMergeState, g: Group): void;
  /** Called when promoting a parent into the live set — subclass may notify generators. */
  startContainerMerge(ms: DirectedMergeState, c: Rectangular, mp: MergePlane): void;
  isContainerCompleteInner(c: Rectangular, ms: DirectedMergeState, mp: MergePlane): boolean;
}

/** Merge orientation arrays onto the compound and register in csi.contents. */
export function updateContainers(group: CompoundGroup, ms: DirectedMergeState): void {
  const mp = DirectedGroupAxis.getState(group);
  group.containerOrientations = mergeOrientations(group.a, group.b, (c) =>
    ms.isContainerIncomplete(c, mp),
  );
  for (const o of group.containerOrientations) {
    ms.addGroupToContainer(group, o.container, o);
  }
}

/**
 * If the provided group doesn't need any more merging, remove it from the merge state, and
 * potentially, promote it's container (per plane).
 */
export function checkGroupsContainersAreComplete(
  host: ContainerLifecycleHost,
  group: Group,
  ms: DirectedMergeState,
): void {
  const mp = DirectedGroupAxis.getState(group);
  const containers2 = [...ms.containersFor(group)];
  for (const container of containers2) {
    if (isContainerComplete(host, container, ms, mp)) {
      completeContainer(host, ms, container, mp);
    }
  }
}

export function isContainerComplete(
  host: ContainerLifecycleHost,
  c: Rectangular,
  ms: DirectedMergeState,
  mp: MergePlane,
): boolean {
  const csi = ms.getStateFor(c, mp)!;
  if (csi.done) return true;
  if (csi.incompleteSubcontainers.size > 0) {
    return false;
  }
  csi.done = host.isContainerCompleteInner(c, ms, mp);
  return csi.done;
}

export function isContainerMergeable(
  c: Rectangular,
  ms: DirectedMergeState,
  mp: MergePlane,
): boolean {
  const csi = ms.getStateFor(c, mp)!;
  return csi.incompleteSubcontainers.size === 0;
}

export function completeContainer(
  host: ContainerLifecycleHost,
  ms: DirectedMergeState,
  c: Rectangular,
  mp: MergePlane,
): void {
  host.log.send(host.log.go() ? null : `Completed container: ${c} plane: ${mp}`);
  const csiChild = ms.getStateFor(c, mp)!;
  csiChild.done = true;
  ms.removeLiveContainer(c, mp);
  const cc = c.getContainer();
  if (cc != null) {
    const csiParent = ms.getStateFor(cc, mp)!;
    csiParent.incompleteSubcontainers.delete(c);
    const toIterate = [...csiChild.contents];
    let promotionOK = true;
    for (const g of toIterate) {
      promotionOK = checkGroupChangeContainer(host, ms, c, cc, g) && promotionOK;
    }
    if (promotionOK) {
      if (isContainerMergeable(cc, ms, mp)) {
        host.startContainerMerge(ms, cc, mp);
      }
      if (isContainerComplete(host, cc, ms, mp)) {
        completeContainer(host, ms, cc, mp);
      }
    }
  }
}

/** Core body of starting a container merge (live container + live groups). */
export function startContainerMergeBody(
  host: ContainerLifecycleHost,
  ms: DirectedMergeState,
  c: Rectangular,
  mp: MergePlane,
): void {
  ms.addLiveContainer(c, mp);
  const csi = ms.getStateFor(c, mp)!;
  for (const g of csi.contents) {
    ms.addLiveGroup(g);
    host.groupChangedContainer(ms, g);
  }
}

function checkGroupChangeContainer(
  host: ContainerLifecycleHost,
  ms: DirectedMergeState,
  c: Rectangular,
  cc: Rectangular,
  g: Group,
): boolean {
  host.log.send("Moving group: " + g.groupOrdinal + " from " + c + " to " + cc);
  const prior = orientationFor(g, c);
  ms.removeGroupFromContainer(g, c);
  const promoted = {
    container: cc,
    direction: prior?.direction ?? null,
    order: prior?.order ?? null,
    total: prior?.total ?? 1,
    count: prior?.count ?? 1,
  };
  const existing = orientationFor(g, cc);
  if (existing != null) {
    replaceOrientation(
      g,
      withOrientation(existing, {
        direction:
          existing.direction === promoted.direction ? existing.direction : "mixed",
        count: existing.count + promoted.count,
        order: null,
      }),
    );
    ms.addGroupToContainer(g, cc);
  } else {
    ms.addGroupToContainer(g, cc, promoted);
  }
  return true;
}

export function initContained(
  ms: DirectedMergeState,
  leaves: LeafGroup[],
  toAdd: LeafGroup,
): void {
  for (const o of toAdd.containerOrientations) {
    ms.addGroupToContainer(toAdd, o.container, o);
  }
  leaves.push(toAdd);
}

export function isContainerCompleteInner(
  c: Rectangular,
  ms: DirectedMergeState,
  mp: MergePlane,
): boolean {
  const csi = ms.getStateFor(c, mp)!;
  if (csi.contents.size >= 2) {
    return false;
  }
  // Directed planes stay open while undirected still has groups that may
  // axis-commit onto them; undirected itself completes at size < 2.
  if (mp !== MergePlane.UNDIRECTED) {
    const undirected = ms.getStateFor(c, MergePlane.UNDIRECTED);
    if (undirected != null && !undirected.done && undirected.contents.size > 0) {
      return false;
    }
  }
  csi.done = true;
  return true;
}
