/**
 * Live H/V {@link Layer} state for queue-driven placement, plus recorded decisions.
 */

import {
  Layout,
  type PlacementConstraintAttempt,
  type PlacementContainerBox,
  type PlacementLayerDecision,
  type PlacementScoreMatrix,
  type PlacementSiblingOverlap,
  type Rectangular,
} from "@kite9/model";
import { LogicException } from "../../../../logging/LogicException.js";
import { isCompoundGroup, type Group } from "../../grouping/basic/group/Group.js";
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
import { DirectedGroupAxis } from "../../grouping/directed/group/DirectedGroupAxis.js";
import { MergePlane } from "../../grouping/directed/merge/MergePlane.js";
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
  polarityLeaves,
  densifyOrder,
  isDirectedLayout,
  isHorizontalLayout,
  layerIndexByLeaf,
  layersOf,
  layersOfGroupNumbers,
  makeLayers,
  rankByLayer,
  sharesLiveRank,
  sideContainerIds,
  type PolarityOrderCheck,
  type SideConstraintAttempt,
} from "./layer-functions.js";

export type LayerPos = { x: number; y: number };

function sameAxis(a: Layout, b: Layout): boolean {
  return isHorizontalLayout(a) === isHorizontalLayout(b);
}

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
    if (purpose === LayoutPurpose.CONTAINER_BOUNDS) {
      const shared = sideA.filter((id) => sideB.includes(id));
      return {
        ok: shared.length === 0,
        detail: shared.length === 0 ? "different containers" : "shared containers",
      };
    }
    if (purpose === LayoutPurpose.CONTAINER_ORDERING) {
      const same =
        sideA.length === sideB.length && sideA.every((id, i) => id === sideB[i]);
      return {
        ok: same,
        detail: same ? "same containers" : "different containers",
      };
    }
    return {};
  }

  /**
   * Separate overlapping sibling boxes after CONTAINER_BOUNDS. Records one
   * decision row per overlapping pair.
   */
  repairSiblingOverlaps(top: Group): void {
    const bounds = uniqueBoundsCompounds(top);
    if (bounds.length === 0) return;
    const pairs = this.siblingOverlaps();
    for (const pair of pairs) {
      const c1 = this.containerById(pair.a);
      const c2 = this.containerById(pair.b);
      if (c1 == null || c2 == null) continue;
      const joined = bounds.some(
        (cg) => compoundTouches(cg, c1) && compoundTouches(cg, c2),
      );
      if (!joined) continue;
      const choice = separatingPolarity(bounds, c1, c2);
      const overlapBefore = this.checkSiblingOverlap();
      const { layers, layerOf } = this.axisLayers(choice.layout);
      const ids1 = this.layerIdsUnder(choice.first, layerOf);
      const ids2 = this.layerIdsUnder(choice.second, layerOf);
      this.lastConstraintAttempts = [];
      const attempts = addSideConstraints(layers, ids1, ids2, true, false);
      this.lastConstraintAttempts = mergeConstraintAttempts(attempts);
      const order = checkPolarityOrder(layers, ids1, ids2, true, false);
      const still = this.siblingOverlaps().some(
        (p) =>
          (p.a === pair.a && p.b === pair.b) || (p.a === pair.b && p.b === pair.a),
      );
      this.recordDecision({
        groupNumber: 0,
        axis: isHorizontalLayout(choice.layout) ? "H" : "V",
        mergePlane:
          choice.compound != null
            ? String(DirectedGroupAxis.getState(choice.compound))
            : null,
        chosen: String(choice.layout),
        sideA: [choice.first.getID()],
        sideB: [choice.second.getID()],
        options: [{ layout: String(choice.layout), score: 0 }],
        hMatrix: null,
        vMatrix: null,
        layoutPurpose: LayoutPurpose.CONTAINER_BOUNDS,
        mergePriority: choice.compound?.mergePriority ?? null,
        networkSize: null,
        groupSize: 0,
        leafOverlap: 0,
        columnOverlap: 0,
        layoutSkipped: false,
        existingOrderCorrect: order.existingOrderCorrect,
        inducesCycle: order.inducesCycle,
        cycleLayers: order.cycleLayers,
        containerMembershipOk: true,
        containerMembership: "different containers",
        siblingOverlap: still,
        siblingOverlapIds: still ? [pair.a, pair.b] : [],
        containerRepair: true,
        repairOutcome: still ? "overlap remains" : "repaired",
      });
      void overlapBefore;
    }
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

function uniqueBoundsCompounds(top: Group): CompoundGroup[] {
  const out: CompoundGroup[] = [];
  const seen = new Set<number>();
  const walk = (g: Group): void => {
    if (!isCompoundGroup(g) || seen.has(g.groupNumber)) return;
    seen.add(g.groupNumber);
    if (g.effectivePurpose() === LayoutPurpose.CONTAINER_BOUNDS) out.push(g);
    walk(g.a);
    walk(g.b);
  };
  walk(top);
  return out;
}

function compoundTouches(cg: CompoundGroup, c: Rectangular): boolean {
  const id = c.getID();
  return sideContainerIds(cg.a).includes(id) || sideContainerIds(cg.b).includes(id);
}

function separatingPolarity(
  bounds: CompoundGroup[],
  c1: Rectangular,
  c2: Rectangular,
): { layout: Layout; first: Rectangular; second: Rectangular; compound: CompoundGroup | null } {
  const joined = bounds.find((cg) => compoundTouches(cg, c1) && compoundTouches(cg, c2));
  if (joined != null && isDirectedLayout(joined.layout)) {
    const layout = joined.layout!;
    const aFirst = aFirstForLayout(layout);
    const aHasC1 = sideContainerIds(joined.a).includes(c1.getID());
    const first = aHasC1 === aFirst ? c1 : c2;
    const second = first === c1 ? c2 : c1;
    return { layout, first, second, compound: joined };
  }

  let horizontal = false;
  if (joined != null) {
    const layout = joined.layout;
    if (layout === Layout.HORIZONTAL) horizontal = true;
    else if (layout === Layout.VERTICAL) horizontal = false;
    else {
      const plane = DirectedGroupAxis.getState(joined);
      horizontal = plane === MergePlane.Y_FIRST_MERGE;
    }
  } else {
    horizontal = false;
  }

  const first = c1.getID() < c2.getID() ? c1 : c2;
  const second = first === c1 ? c2 : c1;
  return {
    layout: horizontal ? Layout.RIGHT : Layout.DOWN,
    first,
    second,
    compound: joined ?? null,
  };
}
