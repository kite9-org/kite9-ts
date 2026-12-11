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
import type { ContainerMode, DirectedMergeState } from "../merge/DirectedMergeState.js";
import { MergePlane } from "../merge/MergePlane.js";

/** Hooks the strategy (and Generator overrides) provide to container lifecycle helpers. */
export interface ContainerLifecycleHost {
  log: Kite9Log;
  groupChangedContainer(ms: DirectedMergeState, g: Group): void;
  /** Called when promoting a parent into the live set — subclass may notify generators. */
  startContainerMerge(ms: DirectedMergeState, c: Rectangular, mp: MergePlane): void;
  isContainerCompleteInner(c: Rectangular, ms: DirectedMergeState, mp: MergePlane): boolean;
}

/**
 * Convert container between UNDIRECTED and XY modes. Starts merges on newly
 * active planes when mergeable.
 */
export function switchContainerMode(
  host: ContainerLifecycleHost,
  ms: DirectedMergeState,
  c: Rectangular,
  target: ContainerMode,
): void {
  const needStart = ms.switchContainerModeData(c, target);
  for (const mp of needStart) {
    if (isContainerMergeable(c, ms, mp) && !ms.isContainerLive(c, mp)) {
      host.startContainerMerge(ms, c, mp);
    }
  }
}

/** Ensure container mode matches the plane we are about to register on. */
export function ensureContainerModeForPlane(
  host: ContainerLifecycleHost,
  ms: DirectedMergeState,
  c: Rectangular,
  mp: MergePlane,
): void {
  const mode = ms.getContainerMode(c);
  if (mp === MergePlane.UNDIRECTED) {
    if (mode === "XY") {
      switchContainerMode(host, ms, c, "UNDIRECTED");
    }
  } else if (mode === "UNDIRECTED") {
    switchContainerMode(host, ms, c, "XY");
  }
}

/** Merge orientation arrays onto the compound and register in csi.contents. */
export function updateContainers(
  group: CompoundGroup,
  ms: DirectedMergeState,
  host: ContainerLifecycleHost,
): void {
  const mp = DirectedGroupAxis.getState(group);
  const candidates = new Set([
    ...ms.containersFor(group.a),
    ...ms.containersFor(group.b),
  ]);
  for (const c of candidates) {
    ensureContainerModeForPlane(host, ms, c, mp);
  }
  group.containerOrientations = mergeOrientations(group.a, group.b, (c) =>
    ms.isContainerIncomplete(c, mp),
  );
  for (const o of group.containerOrientations) {
    ensureContainerModeForPlane(host, ms, o.container, mp);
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
    if (ms.getStateFor(container, mp) == null) continue;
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
  const csi = ms.getStateFor(c, mp);
  if (csi == null) return true; // inactive plane for current mode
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
  const csi = ms.getStateFor(c, mp);
  if (csi == null) return false;
  return csi.incompleteSubcontainers.size === 0;
}

export function completeContainer(
  host: ContainerLifecycleHost,
  ms: DirectedMergeState,
  c: Rectangular,
  mp: MergePlane,
): void {
  const csiChild = ms.getStateFor(c, mp);
  if (csiChild == null) return;
  host.log.send(host.log.go() ? null : `Completed container: ${c} plane: ${mp}`);
  csiChild.done = true;
  ms.removeLiveContainer(c, mp);
  const cc = c.getContainer();
  if (cc != null) {
    ensureContainerModeForPlane(host, ms, cc, mp);
    const csiParent = ms.getStateFor(cc, mp);
    if (csiParent == null) {
      throw new Error(`Parent ${cc} has no CSI for ${mp} after mode ensure`);
    }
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
  const csi = ms.getStateFor(c, mp);
  if (csi == null) return;
  ms.addLiveContainer(c, mp);
  // Deduplicate: undirected-state groups appear on both X and Y
  const seen = new Set<Group>();
  for (const g of csi.contents) {
    if (seen.has(g)) continue;
    seen.add(g);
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
  const state = DirectedGroupAxis.getState(g);
  ms.removeGroupFromContainer(g, c);
  // Child side/body rank is not meaningful on the parent — promoted leftovers are body.
  const promoted = {
    container: cc,
    direction: "body" as const,
    order: null,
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
  } else {
    replaceOrientation(g, promoted);
  }
  ensureContainerModeForPlane(host, ms, cc, state === MergePlane.UNDIRECTED ? MergePlane.UNDIRECTED : state);
  if (ms.getContainerMode(cc) === "XY" && state === MergePlane.UNDIRECTED) {
    ms.addGroupToContainerPlane(g, cc, MergePlane.X_FIRST_MERGE);
    ms.addGroupToContainerPlane(g, cc, MergePlane.Y_FIRST_MERGE);
  } else {
    ms.addGroupToContainer(g, cc);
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
  const csi = ms.getStateFor(c, mp);
  if (csi == null) {
    return true;
  }
  if (csi.contents.size >= 2) {
    return false;
  }
  // Phases are exclusive — no undirected-hold for directed planes.
  csi.done = true;
  return true;
}
