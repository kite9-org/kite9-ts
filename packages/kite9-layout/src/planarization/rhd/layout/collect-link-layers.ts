/**
 * Unordered H/V leaf layers from aligned compound merges, plus applying
 * already-decided ON_CREATION constraints (steps 1–2 of layout).
 *
 * Each unique leaf starts as its own layer per axis; aligned joining compounds
 * fuse sides when each side is already a single component. Dual-parented
 * leaves appear once — no tree-walk duplication.
 */

import { Layout, reverseLayout } from "@kite9/model";
import {
  LayoutSetPoint,
  type CompoundGroup,
} from "../grouping/basic/group/CompoundGroup.js";
import {
  isCompoundGroup,
  isLeafGroup,
  type Group,
} from "../grouping/basic/group/Group.js";
import type { LeafGroup } from "../grouping/basic/group/LeafGroup.js";
import {
  isHorizontalLayout,
  type LayerPlacementContext,
} from "./LayerPlacementContext.js";
import { evaluateLayout } from "./LayoutEvaluator.js";

/** Result of {@link createLayers}: unordered H/V partitions + consumed compounds. */
export type CreateLayersResult = {
  unorderedH: LeafGroup[][];
  unorderedV: LeafGroup[][];
  /**
   * Directed (L/R/U/D) aligned compounds already fused into layers (diagnostics
   * only). Queue exclusion uses `decided` from {@link applyDecidedConstraints},
   * not this list. Axis-only HORIZONTAL/VERTICAL still join layers but are not
   * listed here (they still need L/R or U/D decided).
   */
  consumed: CompoundGroup[];
};

function isDirectedPolarity(ld: Layout | null): boolean {
  return (
    ld === Layout.UP ||
    ld === Layout.DOWN ||
    ld === Layout.LEFT ||
    ld === Layout.RIGHT
  );
}

/** Vertical-axis aligned compounds join unordered H layers. */
function joinsH(cg: CompoundGroup): boolean {
  if (!cg.aligned) return false;
  const ld = cg.layout;
  return (
    ld === Layout.UP || ld === Layout.DOWN || ld === Layout.VERTICAL
  );
}

/** Horizontal-axis aligned compounds join unordered V layers. */
function joinsV(cg: CompoundGroup): boolean {
  if (!cg.aligned) return false;
  const ld = cg.layout;
  return (
    ld === Layout.LEFT || ld === Layout.RIGHT || ld === Layout.HORIZONTAL
  );
}

/** Unique leaves under `group` (dual-parent DAG safe). */
function uniqueLeaves(group: Group): LeafGroup[] {
  const out: LeafGroup[] = [];
  const seenLeaf = new Set<number>();
  const seenCompound = new Set<number>();
  const walk = (g: Group): void => {
    if (isLeafGroup(g)) {
      if (seenLeaf.has(g.groupNumber)) return;
      seenLeaf.add(g.groupNumber);
      out.push(g);
      return;
    }
    if (!isCompoundGroup(g)) return;
    if (seenCompound.has(g.groupNumber)) return;
    seenCompound.add(g.groupNumber);
    walk(g.a);
    walk(g.b);
  };
  walk(group);
  return out;
}

/** Unique compounds under `top` (visit each groupNumber once). */
function uniqueCompounds(top: Group): CompoundGroup[] {
  const out: CompoundGroup[] = [];
  const seen = new Set<number>();
  const walk = (g: Group): void => {
    if (!isCompoundGroup(g)) return;
    if (seen.has(g.groupNumber)) return;
    seen.add(g.groupNumber);
    walk(g.a);
    walk(g.b);
    out.push(g);
  };
  walk(top);
  return out;
}

function makeUnionFind(leaves: LeafGroup[]): {
  find: (id: number) => number;
  union: (a: number, b: number) => void;
  sameComponent: (side: LeafGroup[]) => boolean;
} {
  const parent = new Map<number, number>();
  for (const leaf of leaves) parent.set(leaf.groupNumber, leaf.groupNumber);

  const find = (id: number): number => {
    let root = id;
    while (parent.get(root) !== root) root = parent.get(root)!;
    let cur = id;
    while (cur !== root) {
      const next = parent.get(cur)!;
      parent.set(cur, root);
      cur = next;
    }
    return root;
  };

  const union = (a: number, b: number): void => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };

  const sameComponent = (side: LeafGroup[]): boolean => {
    if (side.length === 0) return false;
    const root = find(side[0]!.groupNumber);
    for (let i = 1; i < side.length; i++) {
      if (find(side[i]!.groupNumber) !== root) return false;
    }
    return true;
  };

  return { find, union, sameComponent };
}

/**
 * Seed one component per leaf, then fuse sides of joining compounds when each
 * side is already a single component (unaligned / wrong-axis = barrier).
 */
function buildAxisLayers(
  leaves: LeafGroup[],
  compounds: CompoundGroup[],
  joins: (cg: CompoundGroup) => boolean,
): { layers: LeafGroup[][]; consumed: CompoundGroup[] } {
  const uf = makeUnionFind(leaves);
  const joining = compounds
    .filter(joins)
    .slice()
    .sort((a, b) => a.size - b.size || a.groupNumber - b.groupNumber);
  const consumedSet = new Set<CompoundGroup>();

  let changed = true;
  while (changed) {
    changed = false;
    for (const cg of joining) {
      const sideA = uniqueLeaves(cg.a);
      const sideB = uniqueLeaves(cg.b);
      if (!uf.sameComponent(sideA) || !uf.sameComponent(sideB)) continue;
      const rootA = uf.find(sideA[0]!.groupNumber);
      const rootB = uf.find(sideB[0]!.groupNumber);
      if (rootA !== rootB) {
        uf.union(rootA, rootB);
        changed = true;
      }
      if (isDirectedPolarity(cg.layout)) consumedSet.add(cg);
    }
  }

  const buckets = new Map<number, LeafGroup[]>();
  for (const leaf of leaves) {
    const root = uf.find(leaf.groupNumber);
    let bucket = buckets.get(root);
    if (bucket == null) {
      bucket = [];
      buckets.set(root, bucket);
    }
    bucket.push(leaf);
  }
  return { layers: [...buckets.values()], consumed: [...consumedSet] };
}

function sortLayers(layers: LeafGroup[][]): LeafGroup[][] {
  return layers
    .map((layer) =>
      layer.slice().sort((a, b) => a.groupNumber - b.groupNumber),
    )
    .sort((a, b) => a[0]!.groupNumber - b[0]!.groupNumber);
}

/**
 * Step 1: seed one H/V layer per unique leaf, fuse via aligned joins, and
 * return directed compounds those fusions consumed (fuse diagnostics only).
 */
export function createLayers(top: Group): CreateLayersResult {
  const leaves = uniqueLeaves(top);
  const compounds = uniqueCompounds(top);
  const h = buildAxisLayers(leaves, compounds, joinsH);
  const v = buildAxisLayers(leaves, compounds, joinsV);
  const consumedSet = new Set<CompoundGroup>([...h.consumed, ...v.consumed]);
  return {
    unorderedH: sortLayers(h.layers),
    unorderedV: sortLayers(v.layers),
    consumed: [...consumedSet],
  };
}

/**
 * True when grouping already fixed the outcome: directed polarity or
 * null non-layout at {@link LayoutSetPoint.ON_CREATION}. Axis-only H/V and
 * open null still need a scored decision in step 3.
 */
export function isLayoutAlreadyDecided(g: CompoundGroup): boolean {
  if (g.getLayoutSetPoint() !== LayoutSetPoint.ON_CREATION) return false;
  const ld = g.layout;
  return ld == null || isDirectedPolarity(ld);
}

/**
 * Step 2: walk the compound tree and apply anything that does not need a
 * scored decision. Directed `ON_CREATION` polarities become layer before-
 * constraints (and recorded decisions). `null` `ON_CREATION` is decided with
 * nothing to apply. Returns the decided set for the placement queue to skip.
 */
export function applyDecidedConstraints(
  ctx: LayerPlacementContext,
  top: Group,
): CompoundGroup[] {
  const decided: CompoundGroup[] = [];
  walkCompounds(top, (g) => {
    if (!isLayoutAlreadyDecided(g)) return;
    decided.push(g);
    const ld = g.layout;
    if (ld == null || !isDirectedPolarity(ld)) return;
    applyPrescribedDirected(ctx, g, ld);
  });
  return decided;
}

/** Bottom-up so nested ON_CREATION constraints (and decision rows) precede parents. */
function walkCompounds(g: Group, visit: (cg: CompoundGroup) => void): void {
  if (!isCompoundGroup(g)) return;
  walkCompounds(g.a, visit);
  walkCompounds(g.b, visit);
  visit(g);
}

function applyPrescribedDirected(
  ctx: LayerPlacementContext,
  g: CompoundGroup,
  ld: Layout,
): void {
  const horiz = isHorizontalLayout(ld);
  const ev = evaluateLayout(g, {
    leafRank: (leaf) => ctx.leafRank(leaf, horiz),
  });
  const aFirst = ld === Layout.RIGHT || ld === Layout.DOWN;
  const naturalScore = aFirst ? ev.aFirstScore : ev.bFirstScore;
  const reversed = reverseLayout(ld)!;
  const reversedScore = aFirst ? ev.bFirstScore : ev.aFirstScore;
  const options = [
    {
      layout: String(ld),
      score: naturalScore,
      exitScore: naturalScore,
      ...(ev.skipped ? { skipped: true as const } : {}),
    },
    {
      layout: String(reversed),
      score: reversedScore,
      exitScore: reversedScore,
      ...(ev.skipped ? { skipped: true as const } : {}),
    },
  ];
  const aHLabel = horiz ? ctx.sideContentsLabel(g.a, true) : "";
  const bHLabel = horiz ? ctx.sideContentsLabel(g.b, true) : "";
  const aVLabel = horiz ? "" : ctx.sideContentsLabel(g.a, false);
  const bVLabel = horiz ? "" : ctx.sideContentsLabel(g.b, false);
  const leafOverlap = ctx.countLeafOverlap(g, ld);
  const columnOverlap = ctx.countColumnOverlap(g);
  const skipApply = leafOverlap === 0 || !!ev.skipped;
  if (!skipApply) {
    ctx.applyLayout(g, ld);
  }
  const optionsMarked = skipApply
    ? options.map((o) => ({ ...o, skipped: true as const }))
    : options;
  ctx.recordDecision({
    groupNumber: g.groupNumber,
    axis: horiz ? "H" : "V",
    chosen: String(ld),
    options: optionsMarked,
    aHLabel,
    aVLabel,
    bHLabel,
    bVLabel,
    layoutSetPoint: g.getLayoutSetPoint() ?? LayoutSetPoint.ON_CREATION,
    networkSize: null,
    groupSize: g.size,
    leafOverlap,
    columnOverlap,
    layoutSkipped: skipApply,
    rankStart: ev.start,
    rankEnd: ev.end,
  });
}
