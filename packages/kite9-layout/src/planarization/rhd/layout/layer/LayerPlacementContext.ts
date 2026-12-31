/**
 * Live H/V {@link Layer} state for queue-driven placement, plus recorded decisions.
 */

import {
  Layout,
  type PlacementConstraintAttempt,
  type PlacementContainerBox,
  type PlacementDecisionLeafPos,
  type PlacementLayerDecision,
  type PlacementScoreMatrix,
  type PlacementSiblingOverlap,
  type Rectangular,
} from "@kite9/model";
import { LogicException } from "../../../../logging/LogicException.js";
import type { Group } from "../../grouping/basic/group/Group.js";
import {
  leafContainer,
  type LeafGroup,
} from "../../grouping/basic/group/LeafGroup.js";
import {
  LayoutPurpose,
  recordsContainerCheck,
  recordsInducesCycle,
  type CompoundGroup,
} from "../../grouping/basic/group/CompoundGroup.js";
import { Layer } from "./Layer.js";
import { containerOrderingSlices } from "../helpers/container-ordering-sides.js";
import {
  evaluateLayout,
  type LayoutEvaluateAxis,
  type LayoutEvaluation,
} from "./LayoutEvaluator.js";
import {
  aFirstForLayout,
  addSideConstraints,
  checkPolarityOrder,
  collectLeaves,
  countApplicableConstraints,
  cycleLayersForEdge,
  polarityLeaves,
  densifyOrder,
  isDirectedLayout,
  isHorizontalLayout,
  layerIndexByLeaf,
  layersOf,
  layersOfGroupNumbers,
  leafLabel,
  makeLayers,
  rankByLayer,
  sharesLiveRank,
  sideContainerIds,
  type PolarityOrderCheck,
  type SideConstraintAttempt,
} from "./layer-functions.js";

export type LayerPos = { x: number; y: number };

type RepairTrial = {
  layout: Layout;
  first: Rectangular;
  second: Rectangular;
  attempts: SideConstraintAttempt[];
  order: PolarityOrderCheck;
  kept: boolean;
};

function sameAxis(a: Layout, b: Layout): boolean {
  return isHorizontalLayout(a) === isHorizontalLayout(b);
}

/**
 * Temporary experiment: compound leaf edges still apply, container lift does not.
 * Set back to `true` to restore {@link LayerPlacementContext.applyLayoutContainers}.
 */
const CONTAINER_LIFT_ENABLED = false;

/**
 * Skip optional apply when A/B share no live (h,v) cell. At
 * CONTAINER_BOUNDS / CONTAINER_ORDERING the trial may still apply when it
 * reduces sibling container overlaps.
 */
export const LEAF_OVERLAP_SKIP_ENABLED = true;

export type LayoutSkipReason = NonNullable<
  PlacementLayerDecision["layoutSkipReason"]
>;

export type ApplyLayoutGate = {
  allowed: boolean;
  reason: LayoutSkipReason | null;
};

type LayerSnapshot = { position: number; forward: Layer[] };

function overlapPairKey(pair: PlacementSiblingOverlap): string {
  return pair.a < pair.b ? `${pair.a}|${pair.b}` : `${pair.b}|${pair.a}`;
}

function overlapPairSet(
  pairs: readonly PlacementSiblingOverlap[],
): Set<string> {
  return new Set(pairs.map(overlapPairKey));
}

/** True when `after` adds a sibling overlap that `before` did not have. */
function siblingOverlapWorsens(
  before: readonly PlacementSiblingOverlap[],
  after: readonly PlacementSiblingOverlap[],
): boolean {
  const prev = overlapPairSet(before);
  for (const key of overlapPairSet(after)) {
    if (!prev.has(key)) return true;
  }
  return after.length > before.length;
}

/** True when `after` has fewer sibling overlaps and no new pair. */
function siblingOverlapReduces(
  before: readonly PlacementSiblingOverlap[],
  after: readonly PlacementSiblingOverlap[],
): boolean {
  return after.length < before.length && !siblingOverlapWorsens(before, after);
}

/** One row per edge. A later successful add replaces an earlier cycle skip. */
function mergeConstraintAttempts(
  attempts: SideConstraintAttempt[],
): PlacementConstraintAttempt[] {
  const byEdge = new Map<string, PlacementConstraintAttempt>();
  for (const attempt of attempts) {
    const key = `${attempt.from},${attempt.to}`;
    const prev = byEdge.get(key);
    if (prev?.applied) continue;
    byEdge.set(key, {
      from: attempt.from,
      to: attempt.to,
      applied: attempt.applied,
    });
  }
  return [...byEdge.values()].sort(
    (a, b) => a.from - b.from || a.to - b.to,
  );
}

export type LayerPlacementResult = {
  position: Map<number, LayerPos>;
  hOrder: Set<number>[];
  vOrder: Set<number>[];
  hLayerOf: Map<number, number>;
  vLayerOf: Map<number, number>;
  decisions: PlacementLayerDecision[];
  containerBoxes: PlacementContainerBox[];
  siblingOverlaps: PlacementSiblingOverlap[];
};

/**
 * Shared layer state for {@link DirectionLayoutStrategy}.
 */
export class LayerPlacementContext {
  readonly hLayerOf: Map<number, number>;
  readonly vLayerOf: Map<number, number>;
  readonly hLayers: Layer[];
  readonly vLayers: Layer[];
  readonly decisions: PlacementLayerDecision[] = [];
  /** Edges tried by the latest {@link applyLayout}, consumed by {@link recordDecision}. */
  private lastConstraintAttempts: PlacementConstraintAttempt[] = [];
  /** Sibling overlaps captured by {@link beginDecision}, consumed by {@link recordDecision}. */
  private decisionSiblingOverlapsBefore: PlacementSiblingOverlap[] | null =
    null;
  /**
   * Overlaps from the latest {@link allowApplyLayout} trial of a container
   * decision. Kept even when that trial is rolled back, so the recorded
   * after-state is the chosen direction rather than the restored layers.
   */
  private decisionTrialOverlaps: {
    before: PlacementSiblingOverlap[];
    after: PlacementSiblingOverlap[];
  } | null = null;

  /** leaf groupNumber → immediate Rectangular */
  private readonly leafToContainer = new Map<number, Rectangular>();
  /** leaf groupNumber → positions-view label */
  private readonly leafLabels = new Map<number, string>();
  /** Rectangular → parent Rectangular | null */
  private readonly parentByContainer = new Map<
    Rectangular,
    Rectangular | null
  >();
  /** Rectangular → transitive leaf group numbers under it */
  private readonly leavesUnder = new Map<Rectangular, Set<number>>();

  constructor(
    readonly unorderedH: LeafGroup[][],
    readonly unorderedV: LeafGroup[][],
  ) {
    this.hLayerOf = layerIndexByLeaf(unorderedH);
    this.vLayerOf = layerIndexByLeaf(unorderedV);
    this.hLayers = makeLayers(unorderedH.length);
    this.vLayers = makeLayers(unorderedV.length);
    this.indexContainers(unorderedH, unorderedV);
  }

  private indexContainers(
    unorderedH: LeafGroup[][],
    unorderedV: LeafGroup[][],
  ): void {
    const seen = new Set<number>();
    const visit = (leaf: LeafGroup): void => {
      if (seen.has(leaf.groupNumber)) return;
      seen.add(leaf.groupNumber);
      const immediate = leafContainer(leaf);
      this.leafToContainer.set(leaf.groupNumber, immediate);
      this.leafLabels.set(leaf.groupNumber, leafLabel(leaf));
      let c: Rectangular | null = immediate;
      while (c != null) {
        if (!this.parentByContainer.has(c)) {
          this.parentByContainer.set(c, c.getContainer());
        }
        let under = this.leavesUnder.get(c);
        if (under == null) {
          under = new Set();
          this.leavesUnder.set(c, under);
        }
        under.add(leaf.groupNumber);
        c = c.getContainer();
      }
    };
    for (const bucket of unorderedH) {
      for (const leaf of bucket) visit(leaf);
    }
    for (const bucket of unorderedV) {
      for (const leaf of bucket) visit(leaf);
    }
  }

  private parentContainer(c: Rectangular): Rectangular | null {
    if (this.parentByContainer.has(c)) {
      return this.parentByContainer.get(c) ?? null;
    }
    const p = c.getContainer();
    this.parentByContainer.set(c, p);
    return p;
  }

  private axisLayers(layout: Layout): {
    layers: Layer[];
    layerOf: Map<number, number>;
  } {
    const horizontal = isHorizontalLayout(layout);
    return {
      layers: horizontal ? this.hLayers : this.vLayers,
      layerOf: horizontal ? this.hLayerOf : this.vLayerOf,
    };
  }

  private layerIdsUnder(c: Rectangular, layerOf: Map<number, number>): Set<number> {
    const gns = this.leavesUnder.get(c);
    if (gns == null) return new Set();
    return layersOfGroupNumbers(gns, layerOf);
  }

  /**
   * Edges only — no container lift. Used by compound path and same-depth
   * container content steps.
   */
  private addSideConstraintsForLayout(
    idsA: Set<number>,
    idsB: Set<number>,
    layout: Layout,
    useOverlapFilter: boolean,
  ): SideConstraintAttempt[] {
    const { layers } = this.axisLayers(layout);
    return addSideConstraints(
      layers,
      idsA,
      idsB,
      aFirstForLayout(layout),
      useOverlapFilter,
    );
  }

  /** Drop edges recorded for a decision that will not call {@link applyLayout}. */
  clearAddedConstraints(): void {
    this.lastConstraintAttempts = [];
  }

  private useOverlapFilter(gg: CompoundGroup, forceAllSides: boolean): boolean {
    return !forceAllSides && !gg.forcesAllSides();
  }

  /**
   * Pre-apply order and cycle check for the compound sides this polarity
   * would constrain. Call before {@link applyLayout}.
   */
  checkPolarity(
    gg: CompoundGroup,
    layout: Layout,
    forceAllSides = false,
  ): PolarityOrderCheck {
    if (!isDirectedLayout(layout)) {
      return { existingOrderCorrect: true, inducesCycle: false, cycleLayers: [] };
    }
    const slices = containerOrderingSlices(gg, layout);
    const { layers, layerOf } = this.axisLayers(layout);
    if (slices != null) {
      let existingOrderCorrect = true;
      let inducesCycle = false;
      const cycleLayers: number[][] = [];
      for (const slice of slices) {
        if (!isDirectedLayout(slice.layout) || !sameAxis(layout, slice.layout)) {
          continue;
        }
        const order = checkPolarityOrder(
          layers,
          layersOf(slice.leavesA, layerOf),
          layersOf(slice.leavesB, layerOf),
          aFirstForLayout(slice.layout),
          this.useOverlapFilter(gg, forceAllSides),
        );
        existingOrderCorrect = existingOrderCorrect && order.existingOrderCorrect;
        inducesCycle = inducesCycle || order.inducesCycle;
        cycleLayers.push(...order.cycleLayers);
      }
      return { existingOrderCorrect, inducesCycle, cycleLayers };
    }
    const { leavesA, leavesB } = polarityLeaves(gg);
    return checkPolarityOrder(
      layers,
      layersOf(leavesA, layerOf),
      layersOf(leavesB, layerOf),
      aFirstForLayout(layout),
      this.useOverlapFilter(gg, forceAllSides),
    );
  }

  /**
   * Compound side path: before-edges for leaf layers, then recursive container
   * lift from each unique leafContainer pair.
   */
  private constrainSides(
    leavesA: LeafGroup[],
    leavesB: LeafGroup[],
    layout: Layout,
    useOverlapFilter: boolean,
    attempts: SideConstraintAttempt[],
  ): void {
    const { layerOf } = this.axisLayers(layout);
    attempts.push(
      ...this.addSideConstraintsForLayout(
        layersOf(leavesA, layerOf),
        layersOf(leavesB, layerOf),
        layout,
        useOverlapFilter,
      ),
    );

    if (!CONTAINER_LIFT_ENABLED) return;

    const containersA = new Set<Rectangular>();
    const containersB = new Set<Rectangular>();
    for (const leaf of leavesA) {
      containersA.add(
        this.leafToContainer.get(leaf.groupNumber) ?? leafContainer(leaf),
      );
    }
    for (const leaf of leavesB) {
      containersB.add(
        this.leafToContainer.get(leaf.groupNumber) ?? leafContainer(leaf),
      );
    }
    for (const ca of containersA) {
      for (const cb of containersB) {
        if (ca !== cb) this.applyLayoutContainers(ca, cb, layout, attempts);
      }
    }
  }

  /**
   * Recursive container polarity: content constraints only at equal depth;
   * unequal depth lifts the deeper side only.
   */
  private applyLayoutContainers(
    c1: Rectangular,
    c2: Rectangular,
    layout: Layout,
    attempts: SideConstraintAttempt[],
  ): void {
    if (c1 === c2) return;

    const d1 = c1.getDepth();
    const d2 = c2.getDepth();
    if (d1 > d2) {
      const p1 = this.parentContainer(c1);
      if (p1 == null) {
        throw new LogicException(
          `applyLayoutContainers: missing parent for deeper container ${c1.getID()}`,
        );
      }
      this.applyLayoutContainers(p1, c2, layout, attempts);
      return;
    }
    if (d2 > d1) {
      const p2 = this.parentContainer(c2);
      if (p2 == null) {
        throw new LogicException(
          `applyLayoutContainers: missing parent for deeper container ${c2.getID()}`,
        );
      }
      this.applyLayoutContainers(c1, p2, layout, attempts);
      return;
    }

    const { layers, layerOf } = this.axisLayers(layout);
    const ids1 = this.layerIdsUnder(c1, layerOf);
    const ids2 = this.layerIdsUnder(c2, layerOf);
    if (sharesLiveRank(layers, ids1, ids2)) {
      attempts.push(...this.addSideConstraintsForLayout(ids1, ids2, layout, true));
    }

    const p1 = this.parentContainer(c1);
    const p2 = this.parentContainer(c2);
    if (p1 == null || p2 == null) {
      throw new LogicException(
        `applyLayoutContainers: missing parent at matched depth (${c1.getID()}, ${c2.getID()})`,
      );
    }
    this.applyLayoutContainers(p1, p2, layout, attempts);
  }

  /** Current raw Layer.position for a leaf (0 if unknown). */
  leafRank(leaf: LeafGroup, horiz: boolean): number {
    const layerOf = horiz ? this.hLayerOf : this.vLayerOf;
    const layers = horiz ? this.hLayers : this.vLayers;
    const id = layerOf.get(leaf.groupNumber);
    if (id == null) return 0;
    return layers[id]?.position ?? 0;
  }

  /** How many new before-edges this polarity can still add without cycling. */
  countApplicable(gg: CompoundGroup, layout: Layout): number {
    if (!isDirectedLayout(layout)) return 0;
    const slices = containerOrderingSlices(gg, layout);
    const { layers, layerOf } = this.axisLayers(layout);
    const useOverlapFilter = !gg.forcesAllSides();
    if (slices != null) {
      let n = 0;
      for (const slice of slices) {
        if (!isDirectedLayout(slice.layout) || !sameAxis(layout, slice.layout)) {
          continue;
        }
        n += countApplicableConstraints(
          layers,
          layersOf(slice.leavesA, layerOf),
          layersOf(slice.leavesB, layerOf),
          aFirstForLayout(slice.layout),
          useOverlapFilter,
        );
      }
      return n;
    }
    const { leavesA, leavesB } = polarityLeaves(gg);
    return countApplicableConstraints(
      layers,
      layersOf(leavesA, layerOf),
      layersOf(leavesB, layerOf),
      aFirstForLayout(layout),
      useOverlapFilter,
    );
  }

  /** Axis callbacks for {@link evaluateLayout}. */
  evaluateAxis(horizontal: boolean): LayoutEvaluateAxis {
    const layerOf = horizontal ? this.hLayerOf : this.vLayerOf;
    return {
      leafRank: (leaf) => this.leafRank(leaf, horizontal),
      leafLayerId: (leaf) => layerOf.get(leaf.groupNumber) ?? 0,
      horizontal,
    };
  }

  evaluateCompound(gg: CompoundGroup, horizontal: boolean): LayoutEvaluation {
    return evaluateLayout(gg, this.evaluateAxis(horizontal));
  }

  /**
   * Score matrices for the axes that were scored (null when unused / no shared rank).
   */
  scoreMatrices(
    gg: CompoundGroup,
    axes: { horizontal?: boolean; vertical?: boolean },
  ): {
    hMatrix: PlacementScoreMatrix | null;
    vMatrix: PlacementScoreMatrix | null;
  } {
    return {
      hMatrix: axes.horizontal ? this.evaluateCompound(gg, true).matrix : null,
      vMatrix: axes.vertical ? this.evaluateCompound(gg, false).matrix : null,
    };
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
   * grouping-closed / axis-only / `forceAllSides` uses all side layer ids.
   * Then recursively lifts container hierarchy. Returns newly added edges.
   */
  applyLayout(
    gg: CompoundGroup,
    layout: Layout,
    forceAllSides = false,
  ): number {
    this.lastConstraintAttempts = [];
    if (!isDirectedLayout(layout)) return 0;
    const attempts: SideConstraintAttempt[] = [];
    const slices = containerOrderingSlices(gg, layout);
    if (slices != null) {
      for (const slice of slices) {
        if (!isDirectedLayout(slice.layout) || !sameAxis(layout, slice.layout)) {
          continue;
        }
        this.constrainSides(
          slice.leavesA,
          slice.leavesB,
          slice.layout,
          this.useOverlapFilter(gg, forceAllSides),
          attempts,
        );
      }
    } else {
      const { leavesA, leavesB } = polarityLeaves(gg);
      this.constrainSides(
        leavesA,
        leavesB,
        layout,
        this.useOverlapFilter(gg, forceAllSides),
        attempts,
      );
    }
    this.lastConstraintAttempts = mergeConstraintAttempts(attempts);
    return this.lastConstraintAttempts.filter((attempt) => attempt.applied)
      .length;
  }

  private snapshotLayers(): { h: LayerSnapshot[]; v: LayerSnapshot[] } {
    return {
      h: this.hLayers.map((layer) => layer.snapshot()),
      v: this.vLayers.map((layer) => layer.snapshot()),
    };
  }

  private restoreLayers(snap: { h: LayerSnapshot[]; v: LayerSnapshot[] }): void {
    for (let i = 0; i < this.hLayers.length; i++) {
      this.hLayers[i]!.restore(snap.h[i]!);
    }
    for (let i = 0; i < this.vLayers.length; i++) {
      this.vLayers[i]!.restore(snap.v[i]!);
    }
  }

  /**
   * Decide whether optional apply of `layout` is allowed.
   * LAYERS and LAYER_ORDERING skip only when A and B share no live leaf
   * cell. CONTAINER_BOUNDS and CONTAINER_ORDERING also trial sibling
   * container boxes: a direction that worsens those overlaps is refused,
   * and a no-leaf-overlap apply is allowed only when the trial reduces
   * them. Closed directed polarities (`required`) still apply.
   */
  allowApplyLayout(
    gg: CompoundGroup,
    layout: Layout,
    forceAllSides: boolean,
    required: boolean,
  ): ApplyLayoutGate {
    if (!isDirectedLayout(layout)) {
      return { allowed: false, reason: null };
    }
    if (required) return { allowed: true, reason: null };
    const leafOverlap = this.countLeafOverlap(gg, layout);
    const purpose = gg.getLayoutPurpose() ?? gg.effectivePurpose();
    if (!recordsContainerCheck(purpose)) {
      if (LEAF_OVERLAP_SKIP_ENABLED && leafOverlap === 0) {
        return { allowed: false, reason: "no-leaf-overlap" };
      }
      return { allowed: true, reason: null };
    }
    const before = this.siblingOverlaps();
    const previousAttempts = this.lastConstraintAttempts;
    const snap = this.snapshotLayers();
    this.applyLayout(gg, layout, forceAllSides);
    const after = this.siblingOverlaps();
    this.decisionTrialOverlaps = { before, after };
    this.restoreLayers(snap);
    this.lastConstraintAttempts = previousAttempts;
    if (siblingOverlapWorsens(before, after)) {
      return { allowed: false, reason: "worse-container-overlap" };
    }
    if (
      LEAF_OVERLAP_SKIP_ENABLED &&
      leafOverlap === 0 &&
      !siblingOverlapReduces(before, after)
    ) {
      return { allowed: false, reason: "no-leaf-overlap" };
    }
    return { allowed: true, reason: null };
  }

  /** Capture sibling overlaps before this decision mutates layers. */
  beginDecision(): void {
    this.decisionSiblingOverlapsBefore = this.siblingOverlaps();
    this.decisionTrialOverlaps = null;
  }

  recordDecision(
    d: Omit<
      PlacementLayerDecision,
      "order" | "addedConstraints" | "constraintAttempts" | "leafPositions"
    >,
  ): void {
    const constraintAttempts = this.lastConstraintAttempts.slice();
    const trial = d.containerRepair === true ? null : this.decisionTrialOverlaps;
    const before =
      trial?.before ??
      this.decisionSiblingOverlapsBefore ??
      this.siblingOverlaps();
    const after = trial?.after ?? this.siblingOverlaps();
    const recordOverlaps =
      recordsContainerCheck(d.layoutPurpose) || d.containerRepair === true;
    this.decisions.push({
      ...d,
      ...(recordOverlaps
        ? { siblingOverlapsBefore: before, siblingOverlapsAfter: after }
        : {}),
      addedConstraints: constraintAttempts
        .filter((attempt) => attempt.applied)
        .map((attempt) => [attempt.from, attempt.to]),
      constraintAttempts,
      leafPositions: this.snapshotLeafPositions(),
      order: this.decisions.length,
    });
    this.lastConstraintAttempts = [];
    this.decisionSiblingOverlapsBefore = null;
    this.decisionTrialOverlaps = null;
  }

  /** Leaf labels under `c`, sorted by group number. */
  private leafLabelsUnder(c: Rectangular): string[] {
    const gns = [...(this.leavesUnder.get(c) ?? [])].sort((a, b) => a - b);
    return gns.map((gn) => this.leafLabels.get(gn) ?? `g${gn}`);
  }

  /** Live H/V ranks of every leaf, after the decision just recorded. */
  private snapshotLeafPositions(): PlacementDecisionLeafPos[] {
    const out: PlacementDecisionLeafPos[] = [];
    for (const gn of this.leafToContainer.keys()) {
      const hId = this.hLayerOf.get(gn) ?? 0;
      const vId = this.vLayerOf.get(gn) ?? 0;
      out.push({
        groupNumber: gn,
        x: this.hLayers[hId]?.position ?? 0,
        y: this.vLayers[vId]?.position ?? 0,
      });
    }
    out.sort((a, b) => a.groupNumber - b.groupNumber);
    return out;
  }

  /** Rank box of transitive leaves under `c`, using live H/V layer positions. */
  containerBox(c: Rectangular): PlacementContainerBox | null {
    const gns = this.leavesUnder.get(c);
    if (gns == null || gns.size === 0) return null;
    let minH = Number.POSITIVE_INFINITY;
    let maxH = Number.NEGATIVE_INFINITY;
    let minV = Number.POSITIVE_INFINITY;
    let maxV = Number.NEGATIVE_INFINITY;
    for (const gn of gns) {
      const hId = this.hLayerOf.get(gn) ?? 0;
      const vId = this.vLayerOf.get(gn) ?? 0;
      const h = this.hLayers[hId]?.position ?? 0;
      const v = this.vLayers[vId]?.position ?? 0;
      if (h < minH) minH = h;
      if (h > maxH) maxH = h;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
    const parent = this.parentContainer(c);
    return {
      id: c.getID(),
      parentId: parent?.getID() ?? null,
      minH,
      maxH,
      minV,
      maxV,
    };
  }

  containerBoxes(): PlacementContainerBox[] {
    const out: PlacementContainerBox[] = [];
    for (const c of this.leavesUnder.keys()) {
      const box = this.containerBox(c);
      if (box != null) out.push(box);
    }
    return out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }

  private boxesOverlap(a: PlacementContainerBox, b: PlacementContainerBox): boolean {
    return a.minH <= b.maxH && b.minH <= a.maxH && a.minV <= b.maxV && b.minV <= a.maxV;
  }

  /** Sibling pairs (same parent) whose leaf boxes overlap on both axes. */
  siblingOverlaps(): PlacementSiblingOverlap[] {
    const byParent = new Map<Rectangular | null, Rectangular[]>();
    for (const c of this.leavesUnder.keys()) {
      const parent = this.parentContainer(c);
      let list = byParent.get(parent);
      if (list == null) {
        list = [];
        byParent.set(parent, list);
      }
      list.push(c);
    }
    const out: PlacementSiblingOverlap[] = [];
    for (const [parent, siblings] of byParent) {
      for (let i = 0; i < siblings.length; i++) {
        const a = siblings[i]!;
        const boxA = this.containerBox(a);
        if (boxA == null) continue;
        for (let j = i + 1; j < siblings.length; j++) {
          const b = siblings[j]!;
          const boxB = this.containerBox(b);
          if (boxB == null) continue;
          if (!this.boxesOverlap(boxA, boxB)) continue;
          out.push({
            a: a.getID(),
            b: b.getID(),
            parentId: parent?.getID() ?? null,
          });
        }
      }
    }
    return out;
  }

  checkSiblingOverlap(): { overlaps: boolean; ids: string[] } {
    const pairs = this.siblingOverlaps();
    const ids = new Set<string>();
    for (const pair of pairs) {
      ids.add(pair.a);
      ids.add(pair.b);
    }
    return { overlaps: pairs.length > 0, ids: [...ids].sort() };
  }

  /**
   * Purpose-gated cycle and container fields for a placement decision.
   * LAYERS leaves both columns blank. LAYER_ORDERING records cycle only.
   * CONTAINER_BOUNDS / CONTAINER_ORDERING record cycle and container checks.
   */
  decisionChecks(
    gg: CompoundGroup,
    order: PolarityOrderCheck,
  ): Pick<
    PlacementLayerDecision,
    | "inducesCycle"
    | "cycleLayers"
    | "containerMembershipOk"
    | "containerMembership"
    | "siblingOverlap"
    | "siblingOverlapIds"
  > {
    const purpose = gg.effectivePurpose();
    const out: Pick<
      PlacementLayerDecision,
      | "inducesCycle"
      | "cycleLayers"
      | "containerMembershipOk"
      | "containerMembership"
      | "siblingOverlap"
      | "siblingOverlapIds"
    > = {};
    if (recordsInducesCycle(purpose)) {
      out.inducesCycle = order.inducesCycle;
      out.cycleLayers = order.cycleLayers;
    }
    if (recordsContainerCheck(purpose)) {
      const membership = this.checkContainerMembership(gg);
      const overlap = this.checkSiblingOverlap();
      out.containerMembershipOk = membership.ok;
      out.containerMembership = membership.detail;
      out.siblingOverlap = overlap.overlaps;
      out.siblingOverlapIds = overlap.ids;
    }
    return out;
  }

  checkContainerMembership(gg: CompoundGroup): {
    ok?: boolean;
    detail?: string;
  } {
    const purpose = gg.effectivePurpose();
    const sideA = sideContainerIds(gg.a);
    const sideB = sideContainerIds(gg.b);
    const same =
      sideA.length === sideB.length && sideA.every((id, i) => id === sideB[i]);
    if (purpose === LayoutPurpose.CONTAINER_BOUNDS) {
      return {
        ok: !same,
        detail: same ? "same containers" : "different containers",
      };
    }
    if (purpose === LayoutPurpose.CONTAINER_ORDERING) {
      return {
        ok: same,
        detail: same ? "same containers" : "different containers",
      };
    }
    return {};
  }

  /**
   * Separate overlapping sibling boxes after CONTAINER_BOUNDS. Records one
   * decision row per overlapping pair. Trials whole-container polarities and
   * keeps the first cycle-free direction that clears the pair.
   */
  repairSiblingOverlaps(_top: Group): void {
    const pairs = this.siblingOverlaps();
    const layouts = [Layout.RIGHT, Layout.LEFT, Layout.DOWN, Layout.UP];
    for (const pair of pairs) {
      const cA = this.containerById(pair.a);
      const cB = this.containerById(pair.b);
      if (cA == null || cB == null) continue;

      this.lastConstraintAttempts = [];
      this.beginDecision();

      let kept: RepairTrial | null = null;
      let lastFail: RepairTrial | null = null;
      for (const layout of layouts) {
        const trial = this.trialContainerRepair(cA, cB, layout, pair);
        if (trial.kept) {
          kept = trial;
          break;
        }
        lastFail = trial;
      }

      const result = kept ?? lastFail;
      if (result == null) continue;
      this.lastConstraintAttempts = mergeConstraintAttempts(result.attempts);
      const still = this.pairStillOverlaps(pair);
      this.recordDecision({
        groupNumber: 0,
        axis: isHorizontalLayout(result.layout) ? "H" : "V",
        mergePlane: null,
        chosen: String(result.layout),
        sideA: [result.first.getID()],
        sideB: [result.second.getID()],
        leavesA: this.leafLabelsUnder(result.first),
        leavesB: this.leafLabelsUnder(result.second),
        options: layouts.map((layout) => ({
          layout: String(layout),
          score: 0,
          skipped: kept != null && layout !== kept.layout,
        })),
        hMatrix: null,
        vMatrix: null,
        layoutPurpose: LayoutPurpose.CONTAINER_BOUNDS,
        mergePriority: null,
        networkSize: null,
        groupSize: 0,
        leafOverlap: 0,
        columnOverlap: 0,
        layoutSkipped: false,
        existingOrderCorrect: result.order.existingOrderCorrect,
        inducesCycle: result.order.inducesCycle,
        cycleLayers: result.order.cycleLayers,
        containerMembershipOk: true,
        containerMembership: "different containers",
        siblingOverlap: still,
        siblingOverlapIds: still ? [pair.a, pair.b] : [],
        containerRepair: true,
        repairOutcome: still ? "overlap remains" : "repaired",
      });
    }
  }

  private trialContainerRepair(
    cA: Rectangular,
    cB: Rectangular,
    layout: Layout,
    pair: PlacementSiblingOverlap,
  ): RepairTrial {
    const aFirst = aFirstForLayout(layout);
    const first = aFirst ? cA : cB;
    const second = aFirst ? cB : cA;
    const { layers, layerOf } = this.axisLayers(layout);
    const idsA = this.layerIdsUnder(cA, layerOf);
    const idsB = this.layerIdsUnder(cB, layerOf);
    const order = checkContainerOrder(layers, idsA, idsB, aFirst);
    if (order.inducesCycle) {
      return { layout, first, second, attempts: [], order, kept: false };
    }
    const snap = this.snapshotLayers();
    const attempts = addContainerConstraints(layers, idsA, idsB, aFirst);
    const kept = !this.pairStillOverlaps(pair);
    if (!kept) this.restoreLayers(snap);
    return { layout, first, second, attempts, order, kept };
  }

  private pairStillOverlaps(pair: PlacementSiblingOverlap): boolean {
    return this.siblingOverlaps().some(
      (p) =>
        (p.a === pair.a && p.b === pair.b) || (p.a === pair.b && p.b === pair.a),
    );
  }

  private containerById(id: string): Rectangular | null {
    for (const c of this.leavesUnder.keys()) {
      if (c.getID() === id) return c;
    }
    return null;
  }

  /**
   * Build placement result: bucket co-located layer ids into ordered ranks and
   * map each leaf to `(x, y)`. Live positions from `+1` propagation are already
   * `{0..max}`; this mainly produces `hOrder`/`vOrder` and per-leaf coords.
   */
  output(top: Group): LayerPlacementResult {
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
      containerBoxes: this.containerBoxes(),
      siblingOverlaps: this.siblingOverlaps(),
    };
  }
}

/** Whole-container pairs, including shared layer ids so a fused layer cycles. */
function containerLayerPairs(
  layers: Layer[],
  idsA: Set<number>,
  idsB: Set<number>,
  aFirst: boolean,
): { from: Layer; to: Layer }[] {
  const a = [...idsA];
  const b = [...idsB];
  if (a.length === 0 || b.length === 0) return [];
  const first = aFirst ? a : b;
  const second = aFirst ? b : a;
  const pairs: { from: Layer; to: Layer }[] = [];
  for (const fi of first) {
    const from = layers[fi];
    if (from == null) continue;
    for (const si of second) {
      const to = layers[si];
      if (to == null) continue;
      pairs.push({ from, to });
    }
  }
  return pairs;
}

function addContainerConstraints(
  layers: Layer[],
  idsA: Set<number>,
  idsB: Set<number>,
  aFirst: boolean,
): SideConstraintAttempt[] {
  const attempts: SideConstraintAttempt[] = [];
  for (const { from, to } of containerLayerPairs(layers, idsA, idsB, aFirst)) {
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

function checkContainerOrder(
  layers: Layer[],
  idsA: Set<number>,
  idsB: Set<number>,
  aFirst: boolean,
): PolarityOrderCheck {
  let existingOrderCorrect = true;
  const cycleLayers: number[][] = [];
  const seen = new Set<string>();
  for (const { from, to } of containerLayerPairs(layers, idsA, idsB, aFirst)) {
    if (!(from.position < to.position)) existingOrderCorrect = false;
    if (from !== to && from.canAddBefore(to)) continue;
    const cycle =
      cycleLayersForEdge(from, to) ?? [from.index, to.index, from.index];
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
