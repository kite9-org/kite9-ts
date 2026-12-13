/**
 * Pure layer helpers (no {@link LayerPlacementContext} state).
 */

import { Layout } from "@kite9/model";
import {
  isCompoundGroup,
  isLeafGroup,
  type Group,
} from "../../grouping/basic/group/Group.js";
import {
  leafContainer,
  type LeafGroup,
} from "../../grouping/basic/group/LeafGroup.js";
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

/**
 * Add before-constraints on one axis. RIGHT/DOWN: A before B; LEFT/UP: reverse.
 * With overlap filter: only shared live ranks. Skips pairs that would cycle.
 */
export function addSideConstraints(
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
  let added = 0;
  for (const fi of first) {
    const from = layers[fi]!;
    for (const si of second) {
      const to = layers[si]!;
      if (from.canAddBefore(to)) {
        from.addBefore(to);
        added++;
      }
    }
  }
  return added;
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
