/**
 * Live H/V {@link Layer} state for queue-driven placement, plus recorded decisions.
 */

import {
  Layout,
  type PlacementConstraintAttempt,
  type PlacementLayerDecision,
  type PlacementScoreMatrix,
  type Rectangular,
} from "@kite9/model";
import { LogicException } from "../../../../logging/LogicException.js";
import type { Group } from "../../grouping/basic/group/Group.js";
import {
  leafContainer,
  type LeafGroup,
} from "../../grouping/basic/group/LeafGroup.js";
import {
  LayoutSetPoint,
  type CompoundGroup,
} from "../../grouping/basic/group/CompoundGroup.js";
import { Layer } from "./Layer.js";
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
  densifyOrder,
  isDirectedLayout,
  isHorizontalLayout,
  layerIndexByLeaf,
  layersOf,
  layersOfGroupNumbers,
  makeLayers,
  rankByLayer,
  sharesLiveRank,
  type PolarityOrderCheck,
  type SideConstraintAttempt,
} from "./layer-functions.js";

export type LayerPos = { x: number; y: number };

/**
 * Temporary experiment: compound leaf edges still apply, container lift does not.
 * Set back to `true` to restore {@link LayerPlacementContext.applyLayoutContainers}.
 */
const CONTAINER_LIFT_ENABLED = false;

/**
 * Temporary experiment: skip apply when A/B share no live (h,v) cell.
 * Set back to `true` to restore the 2D leaf-overlap skip.
 */
export const LEAF_OVERLAP_SKIP_ENABLED = false;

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

  /** leaf groupNumber → immediate Rectangular */
  private readonly leafToContainer = new Map<number, Rectangular>();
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
    const setPoint = gg.getLayoutSetPoint();
    return (
      !forceAllSides &&
      setPoint !== LayoutSetPoint.AXIS_FORCED &&
      setPoint !== LayoutSetPoint.FIXED_ON_CREATION
    );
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
    const leavesA = collectLeaves(gg.a);
    const leavesB = collectLeaves(gg.b);
    const { layers, layerOf } = this.axisLayers(layout);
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
    const leavesA = collectLeaves(gg.a);
    const leavesB = collectLeaves(gg.b);
    const { layers, layerOf } = this.axisLayers(layout);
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
   * FIXED_ON_CREATION / AXIS_FORCED / `forceAllSides` uses all side layer ids.
   * Then recursively lifts container hierarchy. Returns newly added edges.
   */
  applyLayout(
    gg: CompoundGroup,
    layout: Layout,
    forceAllSides = false,
  ): number {
    this.lastConstraintAttempts = [];
    if (!isDirectedLayout(layout)) return 0;
    const leavesA = collectLeaves(gg.a);
    const leavesB = collectLeaves(gg.b);
    const attempts: SideConstraintAttempt[] = [];
    this.constrainSides(
      leavesA,
      leavesB,
      layout,
      this.useOverlapFilter(gg, forceAllSides),
      attempts,
    );
    this.lastConstraintAttempts = mergeConstraintAttempts(attempts);
    return this.lastConstraintAttempts.filter((attempt) => attempt.applied)
      .length;
  }

  recordDecision(
    d: Omit<
      PlacementLayerDecision,
      "order" | "addedConstraints" | "constraintAttempts"
    >,
  ): void {
    const constraintAttempts = this.lastConstraintAttempts.slice();
    this.decisions.push({
      ...d,
      addedConstraints: constraintAttempts
        .filter((attempt) => attempt.applied)
        .map((attempt) => [attempt.from, attempt.to]),
      constraintAttempts,
      order: this.decisions.length,
    });
    this.lastConstraintAttempts = [];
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
    };
  }
}
