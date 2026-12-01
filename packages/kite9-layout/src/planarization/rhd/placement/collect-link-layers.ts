/**
 * Unordered H/V leaf layers = connected components via directed links.
 */

import { Direction } from "@kite9/model";
import {
  isCompoundGroup,
  isLeafGroup,
  type Group,
} from "../grouping/basic/group/Group.js";
import type { LeafGroup } from "../grouping/basic/group/LeafGroup.js";
import { DirectedLinkManager } from "../grouping/directed/group/DirectedLinkManager.js";

/**
 * Connected components of leaves joined by directed links in `directions`.
 * Stable order: by lowest groupNumber in each component (unordered).
 */
export function collectLinkConnectedLeafGroups(
  leaves: LeafGroup[],
  directions: readonly Direction[],
): LeafGroup[][] {
  if (leaves.length === 0) return [];
  const parent = new Map<number, number>();
  for (const leaf of leaves) parent.set(leaf.groupNumber, leaf.groupNumber);
  const find = (n: number): number => {
    let p = n;
    while (parent.get(p) !== p) p = parent.get(p)!;
    let cur = n;
    while (parent.get(cur) !== p) {
      const next = parent.get(cur)!;
      parent.set(cur, p);
      cur = next;
    }
    return p;
  };
  const union = (a: number, b: number): void => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };

  const leafNums = new Set(leaves.map((l) => l.groupNumber));
  const mask = DirectedLinkManager.createMask(null, false, false, ...directions);
  for (const leaf of leaves) {
    for (const ld of leaf.linkManager.subset(mask)) {
      ld.processLowestLevel({
        process: (_origin, dest) => {
          if (
            isLeafGroup(dest) &&
            leafNums.has(dest.groupNumber) &&
            dest.groupNumber !== leaf.groupNumber
          ) {
            union(leaf.groupNumber, dest.groupNumber);
          }
        },
      });
    }
  }

  const buckets = new Map<number, LeafGroup[]>();
  for (const leaf of leaves) {
    const root = find(leaf.groupNumber);
    let bucket = buckets.get(root);
    if (!bucket) {
      bucket = [];
      buckets.set(root, bucket);
    }
    bucket.push(leaf);
  }
  return [...buckets.values()]
    .map((group) =>
      group.slice().sort((a, b) => a.groupNumber - b.groupNumber),
    )
    .sort((a, b) => a[0]!.groupNumber - b[0]!.groupNumber);
}

export function collectAllLeaves(top: Group): LeafGroup[] {
  const leafGroups: LeafGroup[] = [];
  const walk = (group: Group, done: Set<Group>): void => {
    if (isLeafGroup(group)) {
      if (done.has(group)) return;
      done.add(group);
      leafGroups.push(group);
      return;
    }
    if (isCompoundGroup(group)) {
      walk(group.a, done);
      walk(group.b, done);
    }
  };
  walk(top, new Set());
  leafGroups.sort((a, b) => a.groupNumber - b.groupNumber);
  return leafGroups;
}
