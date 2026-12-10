/**
 * Builds an axis link-count matrix (Above|Left / overlap layers / Below|Right),
 * then scores A-before-B vs B-before-A from that matrix. Requires at least one
 * shared live rank on the axis.
 */

import type {
  PlacementMatrixSide,
  PlacementScoreMatrix,
} from "@kite9/model";
import type { CompoundGroup } from "../../grouping/basic/group/CompoundGroup.js";
import {
  isLeafGroup,
  type Group,
} from "../../grouping/basic/group/Group.js";
import type { LeafGroup } from "../../grouping/basic/group/LeafGroup.js";
import { DirectedLinkManager } from "../../grouping/directed/group/DirectedLinkManager.js";
import { collectLeaves } from "./LayerPlacementContext.js";

const ALL_LINKS = DirectedLinkManager.all();

export type LayoutEvaluation = {
  /** True when ranks(A) ∩ ranks(B) is empty — do not apply layout. */
  skipped: boolean;
  aFirstScore: number;
  bFirstScore: number;
  start: number | null;
  end: number | null;
  /** Link-count matrix used for scoring; null when skipped. */
  matrix: PlacementScoreMatrix | null;
};

export type LayoutEvaluateAxis = {
  /** Live densified / constrained rank on the decision axis. */
  leafRank: (leaf: LeafGroup) => number;
  /** Unordered layer id for a leaf on this axis. */
  leafLayerId: (leaf: LeafGroup) => number;
  /** True → `H{id}` contents prefix; false → `V{id}`. */
  horizontal: boolean;
};

type InteriorRow = {
  key: string;
  label: string;
  contents: string;
  side: PlacementMatrixSide;
  liveRank: number;
  leaves: LeafGroup[];
  leafNums: Set<number>;
};

function ranksOf(
  leaves: LeafGroup[],
  leafRank: (leaf: LeafGroup) => number,
): Set<number> {
  const out = new Set<number>();
  for (const leaf of leaves) out.add(leafRank(leaf));
  return out;
}

function destLiveRank(
  dest: Group,
  leafRank: (leaf: LeafGroup) => number,
): number | null {
  if (isLeafGroup(dest)) return leafRank(dest);
  return null;
}

function formatLeafLabel(group: LeafGroup): string {
  let id = `g${group.groupNumber}`;
  const connected = group.connected;
  if (connected != null) id += `(${connected.getID()})`;
  return id;
}

/** One or more layer groups in a co-located position, e.g. `H0: g0; H1: g1`. */
function formatPositionContents(
  horizontal: boolean,
  leaves: LeafGroup[],
  leafLayerId: (leaf: LeafGroup) => number,
): string {
  const prefix = horizontal ? "H" : "V";
  const byLayer = new Map<number, LeafGroup[]>();
  for (const leaf of leaves) {
    const id = leafLayerId(leaf);
    let bucket = byLayer.get(id);
    if (bucket == null) {
      bucket = [];
      byLayer.set(id, bucket);
    }
    bucket.push(leaf);
  }
  return [...byLayer.keys()]
    .sort((a, b) => a - b)
    .map((id) => {
      const body = byLayer
        .get(id)!
        .slice()
        .sort((a, b) => a.groupNumber - b.groupNumber)
        .map(formatLeafLabel)
        .join(", ");
      return `${prefix}${id}: ${body}`;
    })
    .join("; ");
}

/**
 * Undirected link count between two leaf sets (each link counted once).
 */
function countLinksBetween(
  leaves: readonly LeafGroup[],
  otherNums: ReadonlySet<number>,
): number {
  let n = 0;
  for (const leaf of leaves) {
    leaf.processAllLeavingLinks(false, ALL_LINKS, {
      process: (_origin, _destinationGroup, ld) => {
        ld.processLowestLevel({
          process: (from, to, ld2) => {
            if (!isLeafGroup(from) || !isLeafGroup(to)) return;
            if (from.groupNumber !== leaf.groupNumber) return;
            if (!otherNums.has(to.groupNumber)) return;
            if (from.groupNumber > to.groupNumber) return;
            n += ld2.numberOfLinks;
          },
        });
      },
    });
  }
  return n;
}

/**
 * Links from interior leaves to destinations outside the shared live interval.
 */
function countExitLinks(
  leaves: readonly LeafGroup[],
  inside: ReadonlySet<number>,
  leafRank: (leaf: LeafGroup) => number,
  start: number,
  end: number,
  toward: "lo" | "hi",
): number {
  let n = 0;
  for (const leaf of leaves) {
    leaf.processAllLeavingLinks(false, ALL_LINKS, {
      process: (_origin, _destinationGroup, ld) => {
        ld.processLowestLevel({
          process: (from, to, ld2) => {
            if (!isLeafGroup(from) || !isLeafGroup(to)) return;
            if (from.groupNumber !== leaf.groupNumber) return;
            if (inside.has(to.groupNumber)) return;
            const r = destLiveRank(to, leafRank);
            if (r == null) return;
            if (toward === "lo" && r < start) n += ld2.numberOfLinks;
            if (toward === "hi" && r >= end) n += ld2.numberOfLinks;
          },
        });
      },
    });
  }
  return n;
}

/** Edge row keys/labels: V → Above/Below; H → Left/Right. */
function edgeKeys(horizontal: boolean): {
  lo: { key: string; label: string };
  hi: { key: string; label: string };
} {
  return horizontal
    ? {
        lo: { key: "left", label: "Left" },
        hi: { key: "right", label: "Right" },
      }
    : {
        lo: { key: "above", label: "Above" },
        hi: { key: "below", label: "Below" },
      };
}

/**
 * One interior row per (side, liveRank) — co-located same-side layers share a
 * scored position, so their contents/links are combined.
 */
function buildInteriorRows(
  overlapA: LeafGroup[],
  overlapB: LeafGroup[],
  leafRank: (leaf: LeafGroup) => number,
  leafLayerId: (leaf: LeafGroup) => number,
  horizontal: boolean,
): InteriorRow[] {
  type Bucket = {
    side: PlacementMatrixSide;
    liveRank: number;
    leaves: LeafGroup[];
  };
  const buckets = new Map<string, Bucket>();
  const add = (side: PlacementMatrixSide, leaf: LeafGroup): void => {
    const liveRank = leafRank(leaf);
    const key = `${side}:${liveRank}`;
    let b = buckets.get(key);
    if (b == null) {
      b = { side, liveRank, leaves: [] };
      buckets.set(key, b);
    }
    b.leaves.push(leaf);
  };
  for (const leaf of overlapA) add("a", leaf);
  for (const leaf of overlapB) add("b", leaf);

  const sorted = [...buckets.values()].sort((x, y) => {
    if (x.liveRank !== y.liveRank) return x.liveRank - y.liveRank;
    if (x.side !== y.side) return x.side === "a" ? -1 : 1;
    return 0;
  });

  return sorted.map((b, i) => {
    const key = String(i);
    return {
      key,
      label: key,
      contents: formatPositionContents(horizontal, b.leaves, leafLayerId),
      side: b.side,
      liveRank: b.liveRank,
      leaves: b.leaves,
      leafNums: new Set(b.leaves.map((l) => l.groupNumber)),
    };
  });
}

function buildScoreMatrix(
  interior: InteriorRow[],
  inside: ReadonlySet<number>,
  leafRank: (leaf: LeafGroup) => number,
  start: number,
  end: number,
  horizontal: boolean,
): PlacementScoreMatrix {
  const { lo, hi } = edgeKeys(horizontal);
  const keys = [lo.key, ...interior.map((r) => r.key), hi.key];
  const n = keys.length;
  const index = new Map(keys.map((k, i) => [k, i]));
  const grid: number[][] = Array.from({ length: n }, () => Array(n).fill(0));

  for (let i = 0; i < interior.length; i++) {
    for (let j = i + 1; j < interior.length; j++) {
      const a = interior[i]!;
      const b = interior[j]!;
      const c = countLinksBetween(a.leaves, b.leafNums);
      const ia = index.get(a.key)!;
      const ib = index.get(b.key)!;
      grid[ia]![ib] = c;
      grid[ib]![ia] = c;
    }
  }

  const iLo = index.get(lo.key)!;
  const iHi = index.get(hi.key)!;
  for (const row of interior) {
    const ii = index.get(row.key)!;
    const toLo = countExitLinks(row.leaves, inside, leafRank, start, end, "lo");
    const toHi = countExitLinks(row.leaves, inside, leafRank, start, end, "hi");
    grid[ii]![iLo] = toLo;
    grid[iLo]![ii] = toLo;
    grid[ii]![iHi] = toHi;
    grid[iHi]![ii] = toHi;
  }

  const linksFor = (rowKey: string): number[] => grid[index.get(rowKey)!]!;

  return {
    keys,
    rows: [
      {
        key: lo.key,
        label: lo.label,
        contents: lo.label,
        side: null,
        links: linksFor(lo.key),
      },
      ...interior.map((r) => ({
        key: r.key,
        label: r.label,
        contents: r.contents,
        side: r.side,
        links: linksFor(r.key),
      })),
      {
        key: hi.key,
        label: hi.label,
        contents: hi.label,
        side: null,
        links: linksFor(hi.key),
      },
    ],
  };
}

/**
 * Assign integer positions to interior rows for one polarity (gap 1 between sides).
 */
function positionsForInterior(
  interior: InteriorRow[],
  aFirst: boolean,
): { pos: Map<string, number>; minPos: number; maxPos: number } {
  const aRows = interior.filter((r) => r.side === "a");
  const bRows = interior.filter((r) => r.side === "b");
  let minA = Infinity;
  let maxA = -Infinity;
  let minB = Infinity;
  let maxB = -Infinity;
  for (const r of aRows) {
    minA = Math.min(minA, r.liveRank);
    maxA = Math.max(maxA, r.liveRank);
  }
  for (const r of bRows) {
    minB = Math.min(minB, r.liveRank);
    maxB = Math.max(maxB, r.liveRank);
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
  const pos = new Map<string, number>();
  let minPos = Infinity;
  let maxPos = -Infinity;
  const put = (key: string, p: number): void => {
    pos.set(key, p);
    minPos = Math.min(minPos, p);
    maxPos = Math.max(maxPos, p);
  };
  for (const r of aRows) {
    const depth = r.liveRank - minA;
    put(r.key, aFirst ? depth : spanB + 1 + depth);
  }
  for (const r of bRows) {
    const depth = r.liveRank - minB;
    put(r.key, aFirst ? spanA + 1 + depth : depth);
  }
  if (!Number.isFinite(minPos)) {
    minPos = 0;
    maxPos = 0;
  }
  return { pos, minPos, maxPos };
}

/**
 * Cost from matrix + polarity positions. Edge rows sit at {@code minPos - 1}
 * and {@code maxPos + 1} so exit distances match interior |Δpos| arithmetic.
 */
function scoreFromMatrix(
  matrix: PlacementScoreMatrix,
  interiorKeys: string[],
  pos: ReadonlyMap<string, number>,
  minPos: number,
  maxPos: number,
  horizontal: boolean,
): number {
  const { lo, hi } = edgeKeys(horizontal);
  const loPos = minPos - 1;
  const hiPos = maxPos + 1;
  const index = new Map(matrix.keys.map((k, i) => [k, i]));
  const iLo = index.get(lo.key)!;
  const iHi = index.get(hi.key)!;
  let cost = 0;
  for (let i = 0; i < interiorKeys.length; i++) {
    const ki = interiorKeys[i]!;
    const pi = pos.get(ki);
    if (pi == null) continue;
    const row = matrix.rows.find((r) => r.key === ki);
    if (row == null) continue;
    for (let j = i + 1; j < interiorKeys.length; j++) {
      const kj = interiorKeys[j]!;
      const pj = pos.get(kj);
      if (pj == null) continue;
      const ij = index.get(kj);
      if (ij == null) continue;
      cost += row.links[ij]! * Math.abs(pi - pj);
    }
    cost += row.links[iLo]! * Math.abs(pi - loPos);
    cost += row.links[iHi]! * Math.abs(pi - hiPos);
  }
  return cost;
}

/**
 * Stamp Pos-column labels from aFirst positions (edges at ±1 outside the span),
 * then reorder rows/keys/link columns by ascending position.
 */
function applyDisplayPositions(
  matrix: PlacementScoreMatrix,
  aFirst: { pos: Map<string, number>; minPos: number; maxPos: number },
  horizontal: boolean,
): void {
  const { lo, hi } = edgeKeys(horizontal);
  const loPos = aFirst.minPos - 1;
  const hiPos = aFirst.maxPos + 1;
  for (const row of matrix.rows) {
    if (row.key === lo.key) {
      row.label = String(loPos);
      continue;
    }
    if (row.key === hi.key) {
      row.label = String(hiPos);
      continue;
    }
    const p = aFirst.pos.get(row.key);
    if (p != null) row.label = String(p);
  }

  const order = matrix.rows
    .map((row, oldIndex) => ({ oldIndex, pos: Number(row.label) }))
    .sort((a, b) => a.pos - b.pos)
    .map((x) => x.oldIndex);
  const oldKeys = matrix.keys.slice();
  const oldRows = matrix.rows.slice();
  matrix.keys = order.map((i) => oldKeys[i]!);
  matrix.rows = order.map((oldI) => {
    const row = oldRows[oldI]!;
    return {
      key: row.key,
      label: row.label,
      contents: row.contents,
      side: row.side,
      links: order.map((j) => row.links[j]!),
    };
  });
}

/**
 * Evaluate layer-span cost for placing A before B vs B before A on one axis.
 * Builds the link matrix first, then scores both polarities from it.
 */
export function evaluateLayout(
  overall: CompoundGroup,
  axis: LayoutEvaluateAxis,
): LayoutEvaluation {
  const { leafRank, leafLayerId, horizontal } = axis;
  const leavesA = collectLeaves(overall.a);
  const leavesB = collectLeaves(overall.b);
  const ranksA = ranksOf(leavesA, leafRank);
  const ranksB = ranksOf(leavesB, leafRank);
  const shared = new Set<number>();
  for (const r of ranksA) {
    if (ranksB.has(r)) shared.add(r);
  }
  if (shared.size === 0) {
    return {
      skipped: true,
      aFirstScore: 0,
      bFirstScore: 0,
      start: null,
      end: null,
      matrix: null,
    };
  }

  let start = Infinity;
  let endMax = -Infinity;
  for (const r of shared) {
    start = Math.min(start, r);
    endMax = Math.max(endMax, r);
  }
  const end = endMax + 1;

  const overlapA = leavesA.filter((l) => shared.has(leafRank(l)));
  const overlapB = leavesB.filter((l) => shared.has(leafRank(l)));
  if (overlapA.length === 0 || overlapB.length === 0) {
    return {
      skipped: true,
      aFirstScore: 0,
      bFirstScore: 0,
      start: null,
      end: null,
      matrix: null,
    };
  }

  const overlapLeaves = [...overlapA, ...overlapB];
  const inside = new Set<number>(overlapLeaves.map((l) => l.groupNumber));
  const interior = buildInteriorRows(
    overlapA,
    overlapB,
    leafRank,
    leafLayerId,
    horizontal,
  );
  const matrix = buildScoreMatrix(
    interior,
    inside,
    leafRank,
    start,
    end,
    horizontal,
  );
  const interiorKeys = interior.map((r) => r.key);

  const aFirstPos = positionsForInterior(interior, true);
  const bFirstPos = positionsForInterior(interior, false);
  applyDisplayPositions(matrix, aFirstPos, horizontal);

  return {
    skipped: false,
    aFirstScore: scoreFromMatrix(
      matrix,
      interiorKeys,
      aFirstPos.pos,
      aFirstPos.minPos,
      aFirstPos.maxPos,
      horizontal,
    ),
    bFirstScore: scoreFromMatrix(
      matrix,
      interiorKeys,
      bFirstPos.pos,
      bFirstPos.minPos,
      bFirstPos.maxPos,
      horizontal,
    ),
    start,
    end,
    matrix,
  };
}
