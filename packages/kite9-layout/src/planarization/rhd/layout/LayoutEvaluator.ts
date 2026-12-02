/**
 * Scores A-before-B vs B-before-A by how many axis ranks each link spans
 * under a hypothetical polarity placement. Requires at least one shared live
 * rank on the axis.
 */

import type { CompoundGroup } from "../grouping/basic/group/CompoundGroup.js";
import {
  isLeafGroup,
  type Group,
} from "../grouping/basic/group/Group.js";
import type { LeafGroup } from "../grouping/basic/group/LeafGroup.js";
import { DirectedLinkManager } from "../grouping/directed/group/DirectedLinkManager.js";
import { collectLeaves } from "./LayerPlacementContext.js";

export type LayoutEvaluation = {
  /** True when ranks(A) ∩ ranks(B) is empty — do not apply layout. */
  skipped: boolean;
  aFirstScore: number;
  bFirstScore: number;
  start: number | null;
  end: number | null;
};

export type LayoutEvaluateAxis = {
  /** Live densified / constrained rank on the decision axis. */
  leafRank: (leaf: LeafGroup) => number;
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

/**
 * Hypothetical axis positions for one polarity: each side keeps its internal
 * live-rank depths (min-normalized); sides sit adjacent with gap 1. Co-located
 * layers (same live rank) share a position — no flattening per layer id.
 */
function positionsForOrder(
  leavesA: LeafGroup[],
  leavesB: LeafGroup[],
  leafRank: (leaf: LeafGroup) => number,
  aFirst: boolean,
): { pos: Map<number, number>; minPos: number; maxPos: number } {
  let minA = Infinity;
  let maxA = -Infinity;
  let minB = Infinity;
  let maxB = -Infinity;
  for (const leaf of leavesA) {
    const r = leafRank(leaf);
    minA = Math.min(minA, r);
    maxA = Math.max(maxA, r);
  }
  for (const leaf of leavesB) {
    const r = leafRank(leaf);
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

  const pos = new Map<number, number>();
  let minPos = Infinity;
  let maxPos = -Infinity;
  const put = (leaf: LeafGroup, p: number): void => {
    pos.set(leaf.groupNumber, p);
    minPos = Math.min(minPos, p);
    maxPos = Math.max(maxPos, p);
  };
  for (const leaf of leavesA) {
    const depth = leafRank(leaf) - minA;
    put(leaf, aFirst ? depth : spanB + 1 + depth);
  }
  for (const leaf of leavesB) {
    const depth = leafRank(leaf) - minB;
    put(leaf, aFirst ? spanA + 1 + depth : depth);
  }
  if (!Number.isFinite(minPos)) {
    minPos = 0;
    maxPos = 0;
  }
  return { pos, minPos, maxPos };
}

/**
 * Cost under one polarity's position map: in-block links pay
 * `numberOfLinks * |pos(from)−pos(to)|`; exits pay distance to the near edge
 * of the placed A∪B span. Undirected in-block pairs counted once.
 */
function scorePositions(
  overall: CompoundGroup,
  inside: ReadonlySet<number>,
  pos: ReadonlyMap<number, number>,
  minPos: number,
  maxPos: number,
  leafRank: (leaf: LeafGroup) => number,
  start: number,
  end: number,
): number {
  let cost = 0;
  const addLeaving = (side: Group): void => {
    side.processAllLeavingLinks(true, DirectedLinkManager.all(), {
      process: (_origin, _destinationGroup, ld) => {
        ld.processLowestLevel({
          process: (from, to, ld2) => {
            if (!isLeafGroup(from) || !isLeafGroup(to)) return;
            const i = pos.get(from.groupNumber);
            if (i == null) return;
            const n = ld2.numberOfLinks;
            if (inside.has(to.groupNumber)) {
              if (from.groupNumber >= to.groupNumber) return;
              const j = pos.get(to.groupNumber);
              if (j == null) return;
              cost += n * Math.abs(i - j);
              return;
            }
            const r = destLiveRank(to, leafRank);
            if (r == null) return;
            if (r >= end) {
              cost += n * (maxPos - i);
            } else if (r < start) {
              cost += n * (i - minPos);
            }
          },
        });
      },
    });
  };
  addLeaving(overall.a);
  addLeaving(overall.b);
  return cost;
}

/**
 * Evaluate layer-span cost for placing A before B vs B before A on one axis.
 */
export function evaluateLayout(
  overall: CompoundGroup,
  axis: LayoutEvaluateAxis,
): LayoutEvaluation {
  const { leafRank } = axis;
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
    };
  }

  let start = Infinity;
  let endMax = -Infinity;
  for (const r of shared) {
    start = Math.min(start, r);
    endMax = Math.max(endMax, r);
  }
  const end = endMax + 1;

  const inside = new Set<number>([
    ...leavesA.map((l) => l.groupNumber),
    ...leavesB.map((l) => l.groupNumber),
  ]);

  const aFirstPos = positionsForOrder(leavesA, leavesB, leafRank, true);
  const bFirstPos = positionsForOrder(leavesA, leavesB, leafRank, false);

  const aFirstScore = scorePositions(
    overall,
    inside,
    aFirstPos.pos,
    aFirstPos.minPos,
    aFirstPos.maxPos,
    leafRank,
    start,
    end,
  );
  const bFirstScore = scorePositions(
    overall,
    inside,
    bFirstPos.pos,
    bFirstPos.minPos,
    bFirstPos.maxPos,
    leafRank,
    start,
    end,
  );

  return {
    skipped: false,
    aFirstScore,
    bFirstScore,
    start,
    end,
  };
}
