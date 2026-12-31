/**
 * Unordered H/V leaf layers from compounds whose purpose is {@link LayoutPurpose.LAYERS},
 * plus applying already-decided directed constraints for one {@link LayoutPurpose}.
 *
 * Each unique leaf starts as its own layer per axis; joining compounds
 * fuse sides when each side is already a single component. Dual-parented
 * leaves appear once — no tree-walk duplication.
 */

import { Direction, Layout } from "@kite9/model";
import {
  fusesLayers,
  isDirectedPolarity,
  LayoutPurpose,
  type CompoundGroup,
} from "../../grouping/basic/group/CompoundGroup.js";
import {
  canOppositeSides,
  orientationFor,
  singleCompassRole,
} from "../../grouping/basic/group/container-orientation.js";
import {
  isCompoundGroup,
  isLeafGroup,
  type Group,
} from "../../grouping/basic/group/Group.js";
import type { LeafGroup } from "../../grouping/basic/group/LeafGroup.js";
import { DirectedGroupAxis } from "../../grouping/directed/group/DirectedGroupAxis.js";
import {
  AXIS_CONTAINER_NEIGHBOUR,
  AXIS_CONTAINER_OPPOSITE_SIDES,
  mergePriorityBase,
} from "../../grouping/directed/priorities.js";
import type { LayerPlacementContext } from "../layer/LayerPlacementContext.js";
import {
  isHorizontalLayout,
  polarityLeaves,
  sideContainerIds,
  sideLeafLabels,
} from "../layer/layer-functions.js";

/** Result of {@link createLayers}: unordered H/V partitions + consumed compounds. */
export type CreateLayersResult = {
  unorderedH: LeafGroup[][];
  unorderedV: LeafGroup[][];
  /**
   * Directed (L/R/U/D) LAYERS compounds already fused into layers
   * (diagnostics only). Queue exclusion uses `decided` from
   * {@link applyDecidedConstraints}, not this list. Axis-only
   * HORIZONTAL/VERTICAL still join layers but are not listed here (they still
   * need L/R or U/D decided).
   */
  consumed: CompoundGroup[];
};

/** Vertical-axis LAYERS compounds join unordered H layers. */
function joinsH(cg: CompoundGroup): boolean {
  if (!fusesLayers(cg)) return false;
  const ld = cg.layout;
  return (
    ld === Layout.UP || ld === Layout.DOWN || ld === Layout.VERTICAL
  );
}

/** Horizontal-axis LAYERS compounds join unordered V layers. */
function joinsV(cg: CompoundGroup): boolean {
  if (!fusesLayers(cg)) return false;
  const ld = cg.layout;
  return (
    ld === Layout.LEFT || ld === Layout.RIGHT || ld === Layout.HORIZONTAL
  );
}

/** Unique leaves under `group` (dual-parent DAG safe). */
export function uniqueLeaves(group: Group): LeafGroup[] {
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
export function uniqueCompounds(top: Group): CompoundGroup[] {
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

function isNeighbourMerge(cg: CompoundGroup): boolean {
  return (
    cg.mergePriority != null &&
    mergePriorityBase(cg.mergePriority) === AXIS_CONTAINER_NEIGHBOUR
  );
}

function isOppositeSidesMerge(cg: CompoundGroup): boolean {
  return (
    cg.mergePriority != null &&
    mergePriorityBase(cg.mergePriority) === AXIS_CONTAINER_OPPOSITE_SIDES
  );
}

/**
 * Leaves of a neighbour compound that occupy the shared neighbour side
 * of a common container. Partner-side leaves stay in their own layers.
 */
function neighbourSideLeaves(
  cg: CompoundGroup,
  axisSides: readonly Direction[],
): LeafGroup[] {
  const want = new Set<Direction>(axisSides);
  const leaves = uniqueLeaves(cg);
  const out: LeafGroup[] = [];
  const seen = new Set<number>();
  for (const oa of cg.a.containerOrientations) {
    const ob = orientationFor(cg.b, oa.container);
    if (ob == null) continue;
    const side = singleCompassRole(oa);
    if (side == null || singleCompassRole(ob) !== side || !want.has(side)) {
      continue;
    }
    for (const leaf of leaves) {
      if (seen.has(leaf.groupNumber)) continue;
      const o = orientationFor(leaf, oa.container);
      if (o == null || singleCompassRole(o) !== side) continue;
      seen.add(leaf.groupNumber);
      out.push(leaf);
    }
  }
  return out;
}

/**
 * Leaves of an opposite-sides compound that occupy the two construction-axis
 * sides of the spanned container. Other leaves in a neighbour-fused fan stay
 * in their own layers.
 */
function oppositeSideLeaves(
  cg: CompoundGroup,
  axisSides: readonly Direction[],
): LeafGroup[] {
  const want = new Set<Direction>(axisSides);
  const leaves = uniqueLeaves(cg);
  const out: LeafGroup[] = [];
  const seen = new Set<number>();
  for (const oa of cg.a.containerOrientations) {
    const ob = orientationFor(cg.b, oa.container);
    if (ob == null) continue;
    const sa = singleCompassRole(oa);
    const sb = singleCompassRole(ob);
    if (!canOppositeSides(sa, sb) || sa == null || sb == null) continue;
    if (!want.has(sa) || !want.has(sb)) continue;
    for (const leaf of leaves) {
      if (seen.has(leaf.groupNumber)) continue;
      const o = orientationFor(leaf, oa.container);
      const side = o == null ? null : singleCompassRole(o);
      if (side !== sa && side !== sb) continue;
      seen.add(leaf.groupNumber);
      out.push(leaf);
    }
  }
  return out;
}

function fuseLeaves(
  uf: ReturnType<typeof makeUnionFind>,
  fused: LeafGroup[],
): boolean {
  if (fused.length < 2) return false;
  let changed = false;
  const root = uf.find(fused[0]!.groupNumber);
  for (let i = 1; i < fused.length; i++) {
    const other = uf.find(fused[i]!.groupNumber);
    if (other !== root) {
      uf.union(root, other);
      changed = true;
    }
  }
  return changed;
}

/**
 * Seed one component per leaf, then fuse sides of joining compounds when each
 * side is already a single component (non-fusing / wrong-axis = barrier).
 * Neighbour merges fuse shared same-side leaves along the construction
 * axis; opposite-sides merges fuse the two spanned-side leaves, even when
 * a child already spans more than one layer.
 */
function buildAxisLayers(
  leaves: LeafGroup[],
  compounds: CompoundGroup[],
  joins: (cg: CompoundGroup) => boolean,
  neighbourSides: readonly Direction[],
  oppositeSides: readonly Direction[],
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
      if (
        isNeighbourMerge(cg) &&
        fuseLeaves(uf, neighbourSideLeaves(cg, neighbourSides))
      ) {
        changed = true;
      }
      if (
        isOppositeSidesMerge(cg) &&
        fuseLeaves(uf, oppositeSideLeaves(cg, oppositeSides))
      ) {
        changed = true;
      }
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
 * Step 1: seed one H/V layer per unique leaf, fuse via LAYERS joins, and
 * return directed compounds those fusions consumed (fuse diagnostics only).
 */
export function createLayers(top: Group): CreateLayersResult {
  const leaves = uniqueLeaves(top);
  const compounds = uniqueCompounds(top);
  // Neighbour merges join along the construction axis (HORIZONTAL on X-first).
  // Opposite-sides merges span the construction axis (RIGHT on X-first).
  const h = buildAxisLayers(
    leaves,
    compounds,
    joinsH,
    [Direction.LEFT, Direction.RIGHT],
    [Direction.UP, Direction.DOWN],
  );
  const v = buildAxisLayers(
    leaves,
    compounds,
    joinsV,
    [Direction.UP, Direction.DOWN],
    [Direction.LEFT, Direction.RIGHT],
  );
  const consumedSet = new Set<CompoundGroup>([...h.consumed, ...v.consumed]);
  return {
    unorderedH: sortLayers(h.layers),
    unorderedV: sortLayers(v.layers),
    consumed: [...consumedSet],
  };
}

/**
 * True when grouping already fixed the outcome: directed polarity or
 * axis-combine null. Axis-only H/V and open null still need a scored decision.
 */
export function isLayoutAlreadyDecided(g: CompoundGroup): boolean {
  if (!g.isLayoutClosed()) return false;
  const ld = g.layout;
  return ld == null || isDirectedPolarity(ld);
}

/** Axis-combine and other closed non-layout compounds. */
export function closedNonLayoutCompounds(top: Group): CompoundGroup[] {
  return uniqueCompounds(top).filter(
    (g) => g.isLayoutClosed() && g.layout == null,
  );
}

/**
 * Walk the compound tree and apply closed directed polarities for `purpose`.
 * Returns the decided set for the placement queue to skip.
 */
export function applyDecidedConstraints(
  ctx: LayerPlacementContext,
  top: Group,
  purpose: LayoutPurpose,
): CompoundGroup[] {
  const decided: CompoundGroup[] = [];
  walkCompounds(top, (g) => {
    if (g.effectivePurpose() !== purpose) return;
    if (!isLayoutAlreadyDecided(g)) return;
    decided.push(g);
    const ld = g.layout;
    if (ld == null || !isDirectedPolarity(ld)) return;
    applyPrescribedDirected(ctx, g, ld);
  });
  return decided;
}

/** Bottom-up so nested closed constraints (and decision rows) precede parents. */
function walkCompounds(g: Group, visit: (cg: CompoundGroup) => void): void {
  if (!isCompoundGroup(g)) return;
  walkCompounds(g.a, visit);
  walkCompounds(g.b, visit);
  visit(g);
}

/**
 * Closed directed polarity: apply constraints only.
 * No PlacementApproach / score matrix (those are for open decisions).
 */
function applyPrescribedDirected(
  ctx: LayerPlacementContext,
  g: CompoundGroup,
  ld: Layout,
): void {
  const horiz = isHorizontalLayout(ld);
  const leafOverlap = ctx.countLeafOverlap(g, ld);
  const columnOverlap = ctx.countColumnOverlap(g);
  const order = ctx.checkPolarity(g, ld, true);
  // Closed directed polarity: consult the apply gate with required=true,
  // so authored order still applies even when sides share no leaf cell.
  const gate = ctx.allowApplyLayout(g, ld, true, true);
  ctx.beginDecision();
  if (gate.allowed) {
    ctx.applyLayout(g, ld, true);
  } else {
    ctx.clearAddedConstraints();
  }
  ctx.recordDecision({
    groupNumber: g.groupNumber,
    axis: horiz ? "H" : "V",
    mergePlane: String(DirectedGroupAxis.getState(g)),
    chosen: String(ld),
    sideA: sideContainerIds(g.a),
    sideB: sideContainerIds(g.b),
    leavesA: sideLeafLabels(polarityLeaves(g).leavesA),
    leavesB: sideLeafLabels(polarityLeaves(g).leavesB),
    options: [{ layout: String(ld), score: 0 }],
    hMatrix: null,
    vMatrix: null,
    layoutPurpose: g.getLayoutPurpose() ?? g.effectivePurpose(),
    mergePriority: g.mergePriority,
    networkSize: null,
    groupSize: g.size,
    leafOverlap,
    columnOverlap,
    layoutSkipped: !gate.allowed,
    ...(gate.reason != null ? { layoutSkipReason: gate.reason } : {}),
    existingOrderCorrect: order.existingOrderCorrect,
    ...ctx.decisionChecks(g, order),
  });
}
