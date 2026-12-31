/**
 * Pure layer helpers (no {@link LayerPlacementContext} state).
 */

import { Layout } from "@kite9/model";
import type { CompoundGroup } from "../../grouping/basic/group/CompoundGroup.js";
import {
  isCompoundGroup,
  isLeafGroup,
  type Group,
} from "../../grouping/basic/group/Group.js";
import {
  leafContainer,
  type LeafGroup,
} from "../../grouping/basic/group/LeafGroup.js";
import {
  mergePriorityBase,
  PERP_LINKED,
} from "../../grouping/directed/priorities.js";
import { Layer } from "./Layer.js";

export function collectLeaves(group: Group, out: LeafGroup[] = []): LeafGroup[] {
  if (isLeafGroup(group)) {
    out.push(group);
    return out;
  }
  if (isCompoundGroup(group)) {
    collectLeaves(group.a, out);
    collectLeaves(group.b, out);
  }
  return out;
}

/**
 * Leaves that a polarity should constrain. `PERP_LINKED` keeps only the
 * endpoints of the cross-axis directed links, so a later join does not widen
 * that order across every descendant of the two sides.
 */
export function polarityLeaves(gg: CompoundGroup): {
  leavesA: LeafGroup[];
  leavesB: LeafGroup[];
} {
  const leavesA = collectLeaves(gg.a);
  const leavesB = collectLeaves(gg.b);
  if (
    gg.mergePriority == null ||
    mergePriorityBase(gg.mergePriority) !== PERP_LINKED
  ) {
    return { leavesA, leavesB };
  }
  const inA = new Set(leavesA);
  const inB = new Set(leavesB);
  const linkedA = new Set<LeafGroup>();
  const linkedB = new Set<LeafGroup>();
  for (const leaf of leavesA) {
    leaf.processLowestLevelLinks({
      process(_origin, _dest, ld) {
        if (ld.direction == null) return;
        ld.processLowestLevel({
          process(origin, destination) {
            if (!isLeafGroup(origin) || !isLeafGroup(destination)) return;
            if (inA.has(origin) && inB.has(destination)) {
              linkedA.add(origin);
              linkedB.add(destination);
            } else if (inB.has(origin) && inA.has(destination)) {
              linkedB.add(origin);
              linkedA.add(destination);
            }
          },
        });
      },
    });
  }
  if (linkedA.size === 0 || linkedB.size === 0) return { leavesA, leavesB };
  return { leavesA: [...linkedA], leavesB: [...linkedB] };
}

/** Positions-view label for a leaf (`g0(A--dl1)`). */
export function leafLabel(leaf: LeafGroup): string {
  const connected = leaf.connected;
  return connected != null
    ? `g${leaf.groupNumber}(${connected.getID()})`
    : `g${leaf.groupNumber}`;
}

/** Unique leaf labels, sorted by group number. */
export function sideLeafLabels(leaves: readonly LeafGroup[]): string[] {
  const seen = new Set<number>();
  const unique: LeafGroup[] = [];
  for (const leaf of leaves) {
    if (seen.has(leaf.groupNumber)) continue;
    seen.add(leaf.groupNumber);
    unique.push(leaf);
  }
  unique.sort((a, b) => a.groupNumber - b.groupNumber);
  return unique.map(leafLabel);
}

/** Distinct owning rectangular IDs under `group`, sorted alphabetically. */
export function sideContainerIds(group: Group): string[] {
  const ids = new Set<string>();
  for (const leaf of collectLeaves(group)) {
    ids.add(leafContainer(leaf).getID());
  }
  return [...ids].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

export function layerIndexByLeaf(layers: LeafGroup[][]): Map<number, number> {
  const out = new Map<number, number>();
  for (let i = 0; i < layers.length; i++) {
    for (const leaf of layers[i]!) {
      out.set(leaf.groupNumber, i);
    }
  }
  return out;
}

export function layersOf(
  leaves: LeafGroup[],
  layerOf: Map<number, number>,
): Set<number> {
  const out = new Set<number>();
  for (const leaf of leaves) {
    const id = layerOf.get(leaf.groupNumber);
    if (id != null) out.add(id);
  }
  return out;
}

/** Layer ids for leaf group numbers via `layerOf`. */
export function layersOfGroupNumbers(
  gns: Iterable<number>,
  layerOf: Map<number, number>,
): Set<number> {
  const out = new Set<number>();
  for (const gn of gns) {
    const id = layerOf.get(gn);
    if (id != null) out.add(id);
  }
  return out;
}

export function makeLayers(count: number): Layer[] {
  const out: Layer[] = [];
  for (let i = 0; i < count; i++) out.push(new Layer(i, count));
  return out;
}

export function sideIds(
  idsA: Set<number>,
  idsB: Set<number>,
): { a: number[]; b: number[] } {
  const shared = new Set<number>();
  for (const id of idsA) {
    if (idsB.has(id)) shared.add(id);
  }
  return {
    a: [...idsA].filter((id) => !shared.has(id)),
    b: [...idsB].filter((id) => !shared.has(id)),
  };
}

/**
 * Keep only layers whose live position is in positions(A) ∩ positions(B)
 * (the tie region polarity is meant to break).
 */
export function overlappingLayerIds(
  layers: Layer[],
  idsA: Set<number>,
  idsB: Set<number>,
): { a: Set<number>; b: Set<number> } {
  const posA = new Set<number>();
  const posB = new Set<number>();
  for (const id of idsA) {
    const layer = layers[id];
    if (layer != null) posA.add(layer.position);
  }
  for (const id of idsB) {
    const layer = layers[id];
    if (layer != null) posB.add(layer.position);
  }
  const sharedPos = new Set<number>();
  for (const p of posA) {
    if (posB.has(p)) sharedPos.add(p);
  }
  const filter = (ids: Set<number>): Set<number> => {
    const out = new Set<number>();
    for (const id of ids) {
      const layer = layers[id];
      if (layer != null && sharedPos.has(layer.position)) out.add(id);
    }
    return out;
  };
  return { a: filter(idsA), b: filter(idsB) };
}

/** True iff the two layer-id sets share at least one live `Layer.position`. */
export function sharesLiveRank(
  layers: Layer[],
  idsA: Set<number>,
  idsB: Set<number>,
): boolean {
  const overlapped = overlappingLayerIds(layers, idsA, idsB);
  return overlapped.a.size > 0 && overlapped.b.size > 0;
}

/**
 * How many before-constraints for this polarity are still admissible
 * (no cycle with existing layer order).
 */
export function countApplicableConstraints(
  layers: Layer[],
  idsA: Set<number>,
  idsB: Set<number>,
  aFirst: boolean,
  useOverlapFilter = true,
): number {
  const scoped = useOverlapFilter
    ? overlappingLayerIds(layers, idsA, idsB)
    : { a: idsA, b: idsB };
  const { a, b } = sideIds(scoped.a, scoped.b);
  if (a.length === 0 || b.length === 0) return 0;
  const first = aFirst ? a : b;
  const second = aFirst ? b : a;
  let n = 0;
  for (const fi of first) {
    const from = layers[fi]!;
    for (const si of second) {
      if (from.canAddBefore(layers[si]!)) n++;
    }
  }
  return n;
}

/** Layer pairs a polarity would constrain, after the overlap filter and shared-id drop. */
export function polarityLayerPairs(
  layers: Layer[],
  idsA: Set<number>,
  idsB: Set<number>,
  aFirst: boolean,
  useOverlapFilter: boolean,
): { from: Layer; to: Layer }[] {
  const scoped = useOverlapFilter
    ? overlappingLayerIds(layers, idsA, idsB)
    : { a: idsA, b: idsB };
  const { a, b } = sideIds(scoped.a, scoped.b);
  if (a.length === 0 || b.length === 0) return [];
  const first = aFirst ? a : b;
  const second = aFirst ? b : a;
  const pairs: { from: Layer; to: Layer }[] = [];
  for (const fi of first) {
    const from = layers[fi]!;
    for (const si of second) {
      pairs.push({ from, to: layers[si]! });
    }
  }
  return pairs;
}

/**
 * Layer indices on the cycle closed by a new `from → to` edge:
 * `to → … → from → to`. Null when `to` cannot already reach `from`.
 */
export function cycleLayersForEdge(from: Layer, to: Layer): number[] | null {
  if (from === to) return null;
  const prev = new Map<Layer, Layer>();
  const queue: Layer[] = [to];
  const seen = new Set<Layer>([to]);
  let found = false;
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur === from) {
      found = true;
      break;
    }
    for (const next of cur.forward) {
      if (seen.has(next)) continue;
      seen.add(next);
      prev.set(next, cur);
      queue.push(next);
    }
  }
  if (!found) return null;
  const layers: Layer[] = [];
  let cur: Layer = from;
  while (cur !== to) {
    layers.push(cur);
    const parent = prev.get(cur);
    if (parent == null) return null;
    cur = parent;
  }
  layers.push(to);
  layers.reverse();
  layers.push(to);
  return layers.map((layer) => layer.index);
}

/** Rotate a closed layer cycle so it starts at the lowest index. */
function normalizeCycle(ids: number[]): number[] {
  if (ids.length < 2) return ids;
  const body = ids[0] === ids[ids.length - 1] ? ids.slice(0, -1) : ids.slice();
  let best = 0;
  for (let i = 1; i < body.length; i++) {
    if (body[i]! < body[best]!) best = i;
  }
  const rotated = body.slice(best).concat(body.slice(0, best));
  rotated.push(rotated[0]!);
  return rotated;
}

export type PolarityOrderCheck = {
  existingOrderCorrect: boolean;
  inducesCycle: boolean;
  cycleLayers: number[][];
};

/**
 * Pre-apply check for one polarity: whether current ranks already satisfy
 * every required before-pair, and whether any of those edges would cycle.
 */
export function checkPolarityOrder(
  layers: Layer[],
  idsA: Set<number>,
  idsB: Set<number>,
  aFirst: boolean,
  useOverlapFilter: boolean,
): PolarityOrderCheck {
  const pairs = polarityLayerPairs(
    layers,
    idsA,
    idsB,
    aFirst,
    useOverlapFilter,
  );
  let existingOrderCorrect = true;
  const cycleLayers: number[][] = [];
  const seen = new Set<string>();
  for (const { from, to } of pairs) {
    if (!(from.position < to.position)) existingOrderCorrect = false;
    if (from.canAddBefore(to)) continue;
    const cycle = normalizeCycle(cycleLayersForEdge(from, to) ?? [from.index, to.index, from.index]);
    const key = cycle.join(",");
    if (seen.has(key)) continue;
    seen.add(key);
    cycleLayers.push(cycle);
  }
  return {
    existingOrderCorrect,
    inducesCycle: cycleLayers.length > 0,
    cycleLayers,
  };
}

export type SideConstraintAttempt = {
  from: number;
  to: number;
  applied: boolean;
};

/**
 * Add before-constraints on one axis. RIGHT/DOWN: A before B; LEFT/UP: reverse.
 * With overlap filter: only shared live ranks. Skips pairs that would cycle.
 * Returns each newly considered edge. Already-present edges are omitted.
 * `applied` is false when the edge would cycle.
 */
export function addSideConstraints(
  layers: Layer[],
  idsA: Set<number>,
  idsB: Set<number>,
  aFirst: boolean,
  useOverlapFilter = true,
): SideConstraintAttempt[] {
  const pairs = polarityLayerPairs(
    layers,
    idsA,
    idsB,
    aFirst,
    useOverlapFilter,
  );
  const attempts: SideConstraintAttempt[] = [];
  for (const { from, to } of pairs) {
    if (from.forward.has(to)) continue;
    if (from.canAddBefore(to)) {
      from.addBefore(to);
      attempts.push({ from: from.index, to: to.index, applied: true });
    } else {
      attempts.push({ from: from.index, to: to.index, applied: false });
    }
  }
  return attempts;
}

/** Densify raw positions to 0..k-1 ranks; same position → same rank. */
export function densifyOrder(layers: Layer[]): Set<number>[] {
  if (layers.length === 0) return [];
  const unique = [...new Set(layers.map((l) => l.position))].sort(
    (a, b) => a - b,
  );
  const rank = new Map<number, number>();
  for (let i = 0; i < unique.length; i++) rank.set(unique[i]!, i);

  const buckets: Set<number>[] = [];
  for (let i = 0; i < unique.length; i++) buckets.push(new Set());
  for (const layer of layers) {
    buckets[rank.get(layer.position)!]!.add(layer.index);
  }
  return buckets;
}

export function rankByLayer(order: Set<number>[]): Map<number, number> {
  const out = new Map<number, number>();
  for (let i = 0; i < order.length; i++) {
    for (const id of order[i]!) out.set(id, i);
  }
  return out;
}

/** Flatten each rank bucket to leaf groups whose layer sits in that bucket. */
export function bucketsToLeafLayers(
  order: Set<number>[],
  unordered: LeafGroup[][],
): LeafGroup[][] {
  return order.map((bucket) => {
    const leaves: LeafGroup[] = [];
    for (const layerId of [...bucket].sort((a, b) => a - b)) {
      const layer = unordered[layerId];
      if (layer) leaves.push(...layer);
    }
    return leaves
      .slice()
      .sort((a, b) => a.groupNumber - b.groupNumber);
  });
}

export function isHorizontalLayout(layout: Layout | null): boolean {
  return layout === Layout.LEFT || layout === Layout.RIGHT;
}

export function isVerticalLayout(layout: Layout | null): boolean {
  return layout === Layout.UP || layout === Layout.DOWN;
}

export function isDirectedLayout(layout: Layout | null): boolean {
  return isHorizontalLayout(layout) || isVerticalLayout(layout);
}

export function aFirstForLayout(layout: Layout): boolean {
  return layout === Layout.RIGHT || layout === Layout.DOWN;
}
