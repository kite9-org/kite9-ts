import { Direction, type Rectangular } from "@kite9/model";
import type { Group } from "../../basic/group/Group.js";
import { DirectedLinkManager } from "../group/DirectedLinkManager.js";
import { MergePlane } from "../merge/MergePlane.js";

/** Directed leavers on either plane (not nearest-/container-restricted). */
export const DIRECTED_LEAVERS_MASK = DirectedLinkManager.createMask(
  MergePlane.UNDIRECTED,
  false,
  false,
  Direction.UP,
  Direction.DOWN,
  Direction.LEFT,
  Direction.RIGHT,
);

/**
 * Whether `combined` may X∪Y axis-combine with its same-leaf twin.
 *
 * Goal: grow one X compound and one Y compound as far as possible before gluing
 * twins into UNDIRECTED. Early combine of small fragments freezes them off-axis
 * and leaves the rest of the plane fragmented.
 *
 * Let A be the leaf ordinals of `combined`. Allow iff:
 *
 * 1. **No directed leavers from A** — `combined` has no remaining directed
 *    U/D/L/R links leaving the group (all directed work for these leaves is
 *    already inside the compound).
 * 2. **Side peers closed** — if any leaf in A holds a compass-side
 *    {@link Group.containerOrientations} entry on container C, every other leaf
 *    that is also a compass-side entry on C must already be in A.
 *
 * Why sides: a side role means this group is on C’s perimeter (ports / L-shapes).
 * Combining before all of C’s side peers sit in the same compound would axis-glue
 * a subset while other side stubs of C still need same-plane merges.
 *
 * Why not body/null peers: body-connected contents of C (e.g. A–B–C inside C with
 * directed links) are not side entries. They may axis-combine among themselves
 * once their own directed leavers are gone (“finish the inside before C”), and
 * they need not be in A when a side stub of C combines with something else.
 */
export function isAxisCombineReady(
  combined: Group,
  sideContainersByOrdinal: ReadonlyMap<number, ReadonlySet<Rectangular>>,
  sideLeafOrdinalsByContainer: ReadonlyMap<Rectangular, ReadonlySet<number>>,
): boolean {
  const leavers = combined.linkManager.subset(DIRECTED_LEAVERS_MASK).length;
  if (leavers > 0) {
    return false;
  }

  const A = new Set<number>();
  combined.addLeafGroupOrdinalsToSet(A);

  const sideContainers = new Set<Rectangular>();
  for (const ordinal of A) {
    const containers = sideContainersByOrdinal.get(ordinal);
    if (containers == null) continue;
    for (const c of containers) sideContainers.add(c);
  }
  if (sideContainers.size === 0) {
    return true;
  }

  for (const c of sideContainers) {
    const peers = sideLeafOrdinalsByContainer.get(c);
    if (peers == null) continue;
    for (const ordinal of peers) {
      if (!A.has(ordinal)) return false;
    }
  }
  return true;
}
