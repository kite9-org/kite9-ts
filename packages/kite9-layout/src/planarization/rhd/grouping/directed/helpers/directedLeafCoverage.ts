import { Direction, type Rectangular } from "@kite9/model";
import { isConnectedRectangular } from "../../../../../common/elements/TypeGuards.js";
import type { Group } from "../../basic/group/Group.js";
import type { LeafGroup } from "../../basic/group/LeafGroup.js";
import { DirectedLinkManager } from "../group/DirectedLinkManager.js";
import { MergePlane } from "../merge/MergePlane.js";

/** Directed leavers on either plane (not nearest-/container-restricted). */
export function directedLeaversMask(): number {
  return DirectedLinkManager.createMask(
    MergePlane.UNDIRECTED,
    false,
    false,
    Direction.UP,
    Direction.DOWN,
    Direction.LEFT,
    Direction.RIGHT,
  );
}

/** B plus nested connected-rectangular containers under each member. */
export function expandNestedContainers(roots: Iterable<Rectangular>): Set<Rectangular> {
  const out = new Set<Rectangular>();
  const stack = [...roots];
  while (stack.length > 0) {
    const c = stack.pop()!;
    if (out.has(c)) continue;
    out.add(c);
    for (const child of c.getContents()) {
      if (isConnectedRectangular(child)) {
        stack.push(child);
      }
    }
  }
  return out;
}

/**
 * Whether two different-axis groups can combine: no live directed work remains outside `combined`.
 *
 * A = leaf ordinals of `combined`.
 * B = immediate containers of those leaves.
 * B2 = B plus nested connected-rectangular containers.
 * C = live leaves in B2 that still have directed leavers (unincluded directed work).
 * Allow iff C ⊆ A.
 */
export function directedLeavesCoveredByCompound(
  combined: Group,
  leafContainerByOrdinal: ReadonlyMap<number, Rectangular>,
  directedLeafOrdinalsByContainer: ReadonlyMap<Rectangular, ReadonlySet<number>>,
  leafByOrdinal: ReadonlyMap<number, LeafGroup>,
): boolean {
  const A = new Set<number>();
  combined.addLeafGroupOrdinalsToSet(A);

  const B = new Set<Rectangular>();
  for (const ordinal of A) {
    const c = leafContainerByOrdinal.get(ordinal);
    if (c != null) B.add(c);
  }
  if (B.size === 0) return true;

  const B2 = expandNestedContainers(B);
  const mask = directedLeaversMask();
  for (const c of B2) {
    const directed = directedLeafOrdinalsByContainer.get(c);
    if (directed == null) continue;
    for (const ordinal of directed) {
      if (A.has(ordinal)) continue;
      const leaf = leafByOrdinal.get(ordinal);
      // Already absorbed into some compound → not unincluded directed work here.
      if (leaf == null || !leaf.live) continue;
      if (leaf.linkManager.subset(mask).length > 0) return false;
    }
  }
  return true;
}
