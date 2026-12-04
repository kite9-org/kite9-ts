/**
 * Live H/V {@link Layer} state for queue-driven placement, plus recorded decisions.
 */

import { Layout, type PlacementLayerDecision } from "@kite9/model";
import {
  isCompoundGroup,
  isLeafGroup,
  type Group,
} from "../grouping/basic/group/Group.js";
import type { LeafGroup } from "../grouping/basic/group/LeafGroup.js";
import {
  LayoutSetPoint,
  type CompoundGroup,
} from "../grouping/basic/group/CompoundGroup.js";
import { Layer } from "./Layer.js";

export type LayerPos = { x: number; y: number };

export type LayerPlacementResult = {
  position: Map<number, LayerPos>;
  hOrder: Set<number>[];
  vOrder: Set<number>[];
  hLayerOf: Map<number, number>;
  vLayerOf: Map<number, number>;
  decisions: PlacementLayerDecision[];
};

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

function formatLeafLabel(group: LeafGroup): string {
  let id = `g${group.groupNumber}`;
  const connected = group.connected;
  if (connected != null) id += `(${connected.getID()})`;
  return id;
}

function layerIndexByLeaf(layers: LeafGroup[][]): Map<number, number> {
  const out = new Map<number, number>();
  for (let i = 0; i < layers.length; i++) {
    for (const leaf of layers[i]!) {
      out.set(leaf.groupNumber, i);
    }
  }
  return out;
}

function layersOf(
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

function makeLayers(count: number): Layer[] {
  const out: Layer[] = [];
  for (let i = 0; i < count; i++) out.push(new Layer(i, count));
  return out;
}

function sideIds(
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

/**
 * How many before-constraints for this polarity are still admissible
 * (no cycle with existing layer order). Only overlapping-rank layers.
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
 * Add before-constraints for a directed compound on one axis.
 * RIGHT/DOWN: each a-layer before each b-layer; LEFT/UP: reverse.
 * With overlap filter: only layers on shared live ranks (tie slice).
 * Without (AXIS_FORCED): all side layer ids. Skips pairs that would cycle.
 */
export function constrainSides(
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

function rankByLayer(order: Set<number>[]): Map<number, number> {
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

/**
 * Shared layer state for {@link DirectionLayoutStrategy}.
 */
export class LayerPlacementContext {
  readonly hLayerOf: Map<number, number>;
  readonly vLayerOf: Map<number, number>;
  readonly hLayers: Layer[];
  readonly vLayers: Layer[];
  readonly decisions: PlacementLayerDecision[] = [];

  constructor(
    readonly unorderedH: LeafGroup[][],
    readonly unorderedV: LeafGroup[][],
  ) {
    this.hLayerOf = layerIndexByLeaf(unorderedH);
    this.vLayerOf = layerIndexByLeaf(unorderedV);
    this.hLayers = makeLayers(unorderedH.length);
    this.vLayers = makeLayers(unorderedV.length);
  }

  /** Current raw Layer.position for a leaf (0 if unknown). */
  leafRank(leaf: LeafGroup, horiz: boolean): number {
    const layerOf = horiz ? this.hLayerOf : this.vLayerOf;
    const layers = horiz ? this.hLayers : this.vLayers;
    const id = layerOf.get(leaf.groupNumber);
    if (id == null) return 0;
    return layers[id]?.position ?? 0;
  }

  /**
   * Hypothetical (x,y) for scoring a polarity without mutating Layers.
   * Placement axis: sides are min-normalized and placed adjacent (gap 1) so
   * Manhattan distances reflect depth from the A–B cut; other axis: live ranks.
   */
  leafPosForPolarity(
    gg: CompoundGroup,
    layout: Layout,
  ): (leaf: LeafGroup) => LayerPos {
    const horizontal = isHorizontalLayout(layout);
    const aFirst = aFirstForLayout(layout);
    const leavesA = collectLeaves(gg.a);
    const leavesB = collectLeaves(gg.b);
    const inA = new Set(leavesA.map((l) => l.groupNumber));
    const inB = new Set(leavesB.map((l) => l.groupNumber));

    let minA = Infinity;
    let maxA = -Infinity;
    let minB = Infinity;
    let maxB = -Infinity;
    for (const leaf of leavesA) {
      const r = this.leafRank(leaf, horizontal);
      minA = Math.min(minA, r);
      maxA = Math.max(maxA, r);
    }
    for (const leaf of leavesB) {
      const r = this.leafRank(leaf, horizontal);
      minB = Math.min(minB, r);
      maxB = Math.max(maxB, r);
    }
    if (!Number.isFinite(minA)) {
      minA = 0;
      maxA = 0;
    }
    if (!Number.isFinite(minB)) {
      minB = 0;
      maxB = 0;
    }
    const spanA = maxA - minA;
    const spanB = maxB - minB;

    const sideRank = (leaf: LeafGroup): number => {
      const base = this.leafRank(leaf, horizontal);
      if (inA.has(leaf.groupNumber)) {
        const depth = base - minA;
        return aFirst ? depth : spanB + 1 + depth;
      }
      if (inB.has(leaf.groupNumber)) {
        const depth = base - minB;
        return aFirst ? spanA + 1 + depth : depth;
      }
      return base;
    };

    return (leaf: LeafGroup): LayerPos => {
      const h = horizontal ? sideRank(leaf) : this.leafRank(leaf, true);
      const v = horizontal ? this.leafRank(leaf, false) : sideRank(leaf);
      return { x: h, y: v };
    };
  }

  /** How many new before-edges this polarity can still add without cycling. */
  countApplicable(gg: CompoundGroup, layout: Layout): number {
    if (!isDirectedLayout(layout)) return 0;
    const leavesA = collectLeaves(gg.a);
    const leavesB = collectLeaves(gg.b);
    const horizontal = isHorizontalLayout(layout);
    const layers = horizontal ? this.hLayers : this.vLayers;
    const layerOf = horizontal ? this.hLayerOf : this.vLayerOf;
    const setPoint = gg.getLayoutSetPoint();
    const useOverlapFilter =
      setPoint !== LayoutSetPoint.AXIS_FORCED &&
      setPoint !== LayoutSetPoint.FIXED_ON_CREATION;
    return countApplicableConstraints(
      layers,
      layersOf(leavesA, layerOf),
      layersOf(leavesB, layerOf),
      aFirstForLayout(layout),
      useOverlapFilter,
    );
  }

  /**
   * Format a side's leaves grouped by unordered layer index on one axis,
   * e.g. `HL2[0]: g0(A), g1(B); HL5[1]: g3(C)` — `[n]` is live
   * {@link Layer.position} before this decision applies.
   */
  sideContentsLabel(side: Group, horizontal: boolean): string {
    const layerOf = horizontal ? this.hLayerOf : this.vLayerOf;
    const layers = horizontal ? this.hLayers : this.vLayers;
    const byLayer = new Map<number, LeafGroup[]>();
    for (const leaf of collectLeaves(side)) {
      const id = layerOf.get(leaf.groupNumber) ?? 0;
      let bucket = byLayer.get(id);
      if (!bucket) {
        bucket = [];
        byLayer.set(id, bucket);
      }
      bucket.push(leaf);
    }
    return [...byLayer.keys()]
      .sort((a, b) => a - b)
      .map((id) => {
        const leaves = byLayer
          .get(id)!
          .slice()
          .sort((a, b) => a.groupNumber - b.groupNumber)
          .map(formatLeafLabel)
          .join(", ");
        const pos = layers[id]?.position ?? 0;
        return `${horizontal ? "H" : "V"}L${id}[${pos}]: ${leaves}`;
      })
      .join("; ");
  }

  /**
   * Pre-decision: count leaves of A∪B that share a live **(h,v)** cell with at
   * least one leaf from the other side. Co-ranking on one axis alone is not
   * overlap — polarity is only useful when it can separate a real 2D clash.
   */
  countLeafOverlap(gg: CompoundGroup, _layout?: Layout): number {
    const leavesA = collectLeaves(gg.a);
    const leavesB = collectLeaves(gg.b);
    const cellKey = (leaf: LeafGroup): string =>
      `${this.leafRank(leaf, true)},${this.leafRank(leaf, false)}`;
    const countAt = (leaves: LeafGroup[]): Map<string, number> => {
      const m = new Map<string, number>();
      for (const leaf of leaves) {
        const k = cellKey(leaf);
        m.set(k, (m.get(k) ?? 0) + 1);
      }
      return m;
    };
    const aAt = countAt(leavesA);
    const bAt = countAt(leavesB);
    let n = 0;
    for (const [k, ca] of aAt) {
      const cb = bAt.get(k);
      if (cb != null && cb > 0) n += ca + cb;
    }
    return n;
  }

  /**
   * Distinct unordered-H ranks (columns) occupied by both A and B.
   */
  countColumnOverlap(gg: CompoundGroup): number {
    const leavesA = collectLeaves(gg.a);
    const leavesB = collectLeaves(gg.b);
    const colsA = new Set(leavesA.map((l) => this.leafRank(l, true)));
    const colsB = new Set(leavesB.map((l) => this.leafRank(l, true)));
    let n = 0;
    for (const c of colsA) {
      if (colsB.has(c)) n++;
    }
    return n;
  }

  /**
   * Apply polarity constraints. Overlapping-rank slice by default (tie break);
   * FIXED_ON_CREATION / AXIS_FORCED / `forceAllSides` uses all side layer ids.
   * Skips edges that would cycle. Returns count added.
   */
  applyLayout(
    gg: CompoundGroup,
    layout: Layout,
    forceAllSides = false,
  ): number {
    if (!isDirectedLayout(layout)) return 0;
    const leavesA = collectLeaves(gg.a);
    const leavesB = collectLeaves(gg.b);
    const horizontal = isHorizontalLayout(layout);
    const layers = horizontal ? this.hLayers : this.vLayers;
    const layerOf = horizontal ? this.hLayerOf : this.vLayerOf;
    const setPoint = gg.getLayoutSetPoint();
    const useOverlapFilter =
      !forceAllSides &&
      setPoint !== LayoutSetPoint.AXIS_FORCED &&
      setPoint !== LayoutSetPoint.FIXED_ON_CREATION;
    return constrainSides(
      layers,
      layersOf(leavesA, layerOf),
      layersOf(leavesB, layerOf),
      aFirstForLayout(layout),
      useOverlapFilter,
    );
  }

  recordDecision(d: Omit<PlacementLayerDecision, "order">): void {
    this.decisions.push({ ...d, order: this.decisions.length });
  }

  densify(top: Group): LayerPlacementResult {
    const allLeaves = collectLeaves(top);
    const hOrder = densifyOrder(this.hLayers);
    const vOrder = densifyOrder(this.vLayers);
    const hRank = rankByLayer(hOrder);
    const vRank = rankByLayer(vOrder);
    const position = new Map<number, LayerPos>();
    for (const leaf of allLeaves) {
      const h = this.hLayerOf.get(leaf.groupNumber) ?? 0;
      const v = this.vLayerOf.get(leaf.groupNumber) ?? 0;
      position.set(leaf.groupNumber, {
        x: hRank.get(h) ?? 0,
        y: vRank.get(v) ?? 0,
      });
    }
    return {
      position,
      hOrder,
      vOrder,
      hLayerOf: this.hLayerOf,
      vLayerOf: this.vLayerOf,
      decisions: this.decisions.slice(),
    };
  }
}
