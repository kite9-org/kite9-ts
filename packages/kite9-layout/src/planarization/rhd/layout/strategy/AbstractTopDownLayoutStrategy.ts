import {
  Layout,
  reverseLayout,
  rotateLayoutAntiClockwise,
  rotateLayoutClockwise,
  type PlacementLayerOption,
} from "@kite9/model";
import { kite9Log, type Kite9Log } from "../../../../logging/Kite9Log.js";
import type { Logable } from "../../../../logging/Logable.js";
import { LogicException } from "../../../../logging/LogicException.js";
import type { GroupResult } from "../../grouping/GroupResult.js";
import {
  LayoutPurpose,
  type CompoundGroup,
} from "../../grouping/basic/group/CompoundGroup.js";
import { isCompoundGroup, type Group } from "../../grouping/basic/group/Group.js";
import { DirectedGroupAxis } from "../../grouping/directed/group/DirectedGroupAxis.js";
import type { LayoutQueue } from "../queue/LayoutQueue.js";
import type { LayoutStrategy } from "./LayoutStrategy.js";
import type { PlacementApproach } from "../approach/PlacementApproach.js";
import { DirectionPlacementApproach } from "../approach/DirectionPlacementApproach.js";
import type { LayerPlacementContext } from "../layer/LayerPlacementContext.js";
import {
  isDirectedLayout,
  isHorizontalLayout,
  polarityLeaves,
  sideContainerIds,
  sideLeafLabels,
} from "../layer/layer-functions.js";

const TOLERANCE = 0.0000001;

type ScoredCandidate = {
  layout: Layout;
  approach: PlacementApproach;
  score: number;
  exitScore: number;
  skipped: boolean;
  rankStart: number | null;
  rankEnd: number | null;
  natural: boolean;
  leafOverlap: number;
};

/**
 * Top-down layout via {@link MostNetworkedFirstLayoutQueue}: seed the root,
 * decide/apply each compound as it is polled, then offer its children.
 */
export abstract class AbstractTopDownLayoutStrategy implements LayoutStrategy, Logable {
  log: Kite9Log = kite9Log(this);
  /** Compounds already decided or deferred for this purpose pass. */
  private decided: Set<CompoundGroup>;
  private purpose: LayoutPurpose | null = null;

  constructor(
    readonly ctx: LayerPlacementContext,
    decided: readonly CompoundGroup[] = [],
  ) {
    this.decided = new Set(decided);
  }

  setDecided(decided: readonly CompoundGroup[]): void {
    this.decided = new Set(decided);
  }

  get prefix(): string {
    return "TDLS";
  }

  get isLoggingEnabled(): boolean {
    return true;
  }

  private chooseBestCompoundGroupPlacement(gg: CompoundGroup): void {
    const ld = gg.layout;
    // layout only — do not use merge-plane isHorizontal / isVertical.
    // null → four-way; H/V → that axis only.
    const canBeHoriz = ld == null || ld === Layout.HORIZONTAL;
    const canBeVert = ld == null || ld === Layout.VERTICAL;
    const canDecideLayout = canBeHoriz || canBeVert;

    this.log.send("Group A: " + gg.a);
    this.log.send("Group B: " + gg.b);

    if (ld == null && gg.isLayoutClosed()) {
      // Axis-combine / NON-LAYOUT: no polarity.
      this.log.send(`Group layout = null (prescribed, done, non-layout)`);
      return;
    }

    if (ld != null && isDirectedLayout(ld)) {
      // Fallback: directed not collected in step 2 (should be rare).
      this.commitDirected(gg, ld);
      return;
    }

    if (canDecideLayout) {
      const hintedLayout = this.getHintedLayout(gg, canBeHoriz, canBeVert, ld);
      const candidates = this.uniqueLayouts([
        this.filterLayout(hintedLayout, canBeHoriz, canBeVert),
        this.filterLayout(reverseLayout(hintedLayout), canBeHoriz, canBeVert),
        this.filterLayout(rotateLayoutClockwise(hintedLayout), canBeHoriz, canBeVert),
        this.filterLayout(
          rotateLayoutAntiClockwise(hintedLayout),
          canBeHoriz,
          canBeVert,
        ),
      ]);
      if (candidates.length === 0) {
        this.log.send(`Group layout = ${ld} (no candidates)`);
        return;
      }
      const scored = candidates.map((layout, i) =>
        this.scoreCandidate(gg, layout, i === 0),
      );
      let best = this.pickBest(scored);
      best = this.preferApplicable(gg, best, scored);
      this.recordAndChoose(gg, scored, best);
      return;
    }

    this.log.send(`Group layout = ${ld}`);
  }

  private uniqueLayouts(layouts: (Layout | null)[]): Layout[] {
    const out: Layout[] = [];
    const seen = new Set<Layout>();
    for (const d of layouts) {
      if (d == null || seen.has(d)) continue;
      seen.add(d);
      out.push(d);
    }
    return out;
  }

  private scoreCandidate(
    gg: CompoundGroup,
    layout: Layout,
    natural: boolean,
  ): ScoredCandidate {
    const approach = this.createPlacementApproach(gg, layout, natural);
    if (approach instanceof DirectionPlacementApproach) {
      approach.scoreOnly();
    } else {
      approach.evaluate();
    }
    const dir =
      approach instanceof DirectionPlacementApproach ? approach : null;
    const exitScore = dir?.exitScore ?? 0;
    const skipped = dir?.skipped ?? false;
    this.log.send(
      this.log.go()
        ? null
        : `${gg.groupNumber} going ${layout}  score: ${approach.score}` +
            (skipped ? " (skipped)" : ` (cost=${exitScore})`),
    );
    return {
      layout,
      approach,
      score: approach.score,
      exitScore,
      skipped,
      rankStart: dir?.rankStart ?? null,
      rankEnd: dir?.rankEnd ?? null,
      natural,
      leafOverlap: this.ctx.countLeafOverlap(gg, layout),
    };
  }

  /**
   * Prefer non-skipped; among those, lower cost wins; ties break on leafOverlap
   * then natural.
   */
  private pickBest(scored: ScoredCandidate[]): ScoredCandidate {
    let best = scored[0]!;
    for (let i = 1; i < scored.length; i++) {
      const next = scored[i]!;
      if (best.skipped && !next.skipped) {
        best = next;
        continue;
      }
      if (!best.skipped && next.skipped) continue;
      if (next.score + TOLERANCE < best.score) {
        best = next;
      } else if (Math.abs(next.score - best.score) <= TOLERANCE) {
        if (next.leafOverlap > best.leafOverlap) {
          best = next;
        } else if (
          next.leafOverlap === best.leafOverlap &&
          next.natural &&
          !best.natural
        ) {
          best = next;
        }
      }
    }
    return best;
  }

  /** Fallback for directed layout already fixed — apply only, no scoring. */
  private commitDirected(gg: CompoundGroup, layout: Layout): void {
    const leafOverlap = this.ctx.countLeafOverlap(gg, layout);
    const columnOverlap = this.ctx.countColumnOverlap(gg);
    const forceApply = gg.forcesAllSides();
    const axis = isHorizontalLayout(layout) ? "H" : "V";
    const order = this.ctx.checkPolarity(gg, layout, forceApply);
    const gate = this.ctx.allowApplyLayout(gg, layout, forceApply, true);
    this.ctx.beginDecision();
    if (gate.allowed) {
      this.ctx.applyLayout(gg, layout, forceApply);
    } else {
      this.ctx.clearAddedConstraints();
    }
    this.ctx.recordDecision({
      groupNumber: gg.groupNumber,
      axis,
      mergePlane: String(DirectedGroupAxis.getState(gg)),
      chosen: String(layout),
      sideA: sideContainerIds(gg.a),
      sideB: sideContainerIds(gg.b),
      leavesA: sideLeafLabels(polarityLeaves(gg).leavesA),
      leavesB: sideLeafLabels(polarityLeaves(gg).leavesB),
      options: [{ layout: String(layout), score: 0 }],
      hMatrix: null,
      vMatrix: null,
      layoutPurpose: gg.getLayoutPurpose() ?? gg.effectivePurpose(),
      mergePriority: gg.mergePriority,
      networkSize: null,
      groupSize: gg.size,
      leafOverlap,
      columnOverlap,
      layoutSkipped: !gate.allowed,
      ...(gate.reason != null ? { layoutSkipReason: gate.reason } : {}),
      existingOrderCorrect: order.existingOrderCorrect,
      ...this.ctx.decisionChecks(gg, order),
    });
    this.log.send(
      gate.allowed
        ? `Group layout = ${layout} (prescribed)`
        : `Group layout skipped for ${layout} (worse container overlap)`,
    );
  }

  private recordAndChoose(
    gg: CompoundGroup,
    scored: ScoredCandidate[],
    best: ScoredCandidate,
  ): void {
    const forceApply = gg.forcesAllSides();
    const options: PlacementLayerOption[] = scored.map((c) => ({
      layout: String(c.layout),
      score: c.score,
      exitScore: c.exitScore,
      ...(c.skipped ? { skipped: true } : {}),
    }));
    const chosen = best.layout;
    const leafOverlap = best.leafOverlap;
    const columnOverlap = this.ctx.countColumnOverlap(gg);
    const axis = isHorizontalLayout(chosen) ? "H" : "V";
    let wantH = false;
    let wantV = false;
    for (const o of options) {
      if (o.layout === Layout.LEFT || o.layout === Layout.RIGHT) wantH = true;
      if (o.layout === Layout.UP || o.layout === Layout.DOWN) wantV = true;
    }
    const matrices = this.ctx.scoreMatrices(gg, {
      horizontal: wantH,
      vertical: wantV,
    });
    const order = this.ctx.checkPolarity(gg, chosen, forceApply);
    this.ctx.clearAddedConstraints();
    this.ctx.beginDecision();
    best.approach.choose();
    const skipped =
      best.approach instanceof DirectionPlacementApproach
        ? best.approach.skipped
        : best.skipped;
    const skipReason =
      best.approach instanceof DirectionPlacementApproach
        ? best.approach.skipReason
        : null;
    // poll() stamps NetworkedItem.size onto linkManager.linkCount.
    this.ctx.recordDecision({
      groupNumber: gg.groupNumber,
      axis,
      mergePlane: String(DirectedGroupAxis.getState(gg)),
      chosen: String(chosen),
      sideA: sideContainerIds(gg.a),
      sideB: sideContainerIds(gg.b),
      leavesA: sideLeafLabels(polarityLeaves(gg).leavesA),
      leavesB: sideLeafLabels(polarityLeaves(gg).leavesB),
      options,
      ...matrices,
      layoutPurpose: gg.getLayoutPurpose() ?? gg.effectivePurpose(),
      mergePriority: gg.mergePriority,
      networkSize: gg.linkManager.linkCount,
      groupSize: gg.size,
      leafOverlap,
      columnOverlap,
      layoutSkipped: skipped,
      ...(skipReason != null ? { layoutSkipReason: skipReason } : {}),
      existingOrderCorrect: order.existingOrderCorrect,
      rankStart: best.rankStart,
      rankEnd: best.rankEnd,
      ...this.ctx.decisionChecks(gg, order),
    });
  }

  private filterLayout(
    naturalLayout: Layout | null,
    horiz: boolean,
    vert: boolean,
  ): Layout | null {
    switch (naturalLayout) {
      case Layout.LEFT:
      case Layout.RIGHT:
        return horiz ? naturalLayout : null;
      case Layout.DOWN:
      case Layout.UP:
        return vert ? naturalLayout : null;
      default:
        if (naturalLayout == null) return null;
        throw new LogicException(`Layout should be definite for an approach: ${naturalLayout}`);
    }
  }

  private getHintedLayout(
    gg: CompoundGroup,
    setHoriz: boolean,
    setVert: boolean,
    prescribed: Layout | null,
  ): Layout | null {
    let out: Layout | null = null;
    const a = gg.a;
    const b = gg.b;
    if (setVert) {
      if (prescribed === Layout.VERTICAL) {
        return this.getVerticalOrdinalLayout(a, b);
      } else if (prescribed == null) {
        out = this.getVerticalOrdinalLayout(a, b);
      }
    }
    if (setHoriz) {
      if (prescribed === Layout.HORIZONTAL) {
        return this.getHorizontalOrdinalLayout(a, b);
      } else if (prescribed == null) {
        out = this.getHorizontalOrdinalLayout(a, b);
      }
    }
    return out;
  }

  private getHorizontalOrdinalLayout(a: Group, b: Group): Layout {
    return a.groupOrdinal < b.groupOrdinal ? Layout.RIGHT : Layout.LEFT;
  }

  private getVerticalOrdinalLayout(a: Group, b: Group): Layout {
    return a.groupOrdinal < b.groupOrdinal ? Layout.DOWN : Layout.UP;
  }

  /**
   * If the score winner cannot add layer constraints, or the apply gate
   * refuses it, prefer the best-scoring candidate that still can.
   */
  private preferApplicable(
    gg: CompoundGroup,
    best: ScoredCandidate,
    scored: ScoredCandidate[],
  ): ScoredCandidate {
    const forceApply = gg.forcesAllSides();
    const winnerOk =
      this.ctx.countApplicable(gg, best.layout) > 0 &&
      this.ctx.allowApplyLayout(gg, best.layout, forceApply, false).allowed;
    if (winnerOk) return best;
    let alt: ScoredCandidate | null = null;
    for (const c of scored) {
      if (c === best) continue;
      if (this.ctx.countApplicable(gg, c.layout) === 0) continue;
      if (!this.ctx.allowApplyLayout(gg, c.layout, forceApply, false).allowed) {
        continue;
      }
      if (alt == null) {
        alt = c;
        continue;
      }
      if (c.score + TOLERANCE < alt.score) {
        alt = c;
      } else if (Math.abs(c.score - alt.score) <= TOLERANCE) {
        if (c.leafOverlap > alt.leafOverlap) alt = c;
        else if (c.leafOverlap === alt.leafOverlap && c.natural && !alt.natural) {
          alt = c;
        }
      }
    }
    return alt ?? best;
  }

  protected abstract createPlacementApproach(
    gg: CompoundGroup,
    ld: Layout | null,
    natural: boolean,
  ): PlacementApproach;

  /**
   * Queue a compound for polarity, or complete ones already decided in step 2
   * and still offer their children so open axis-only descendants can be scored.
   */
  private offerForLayout(g: Group, lq: LayoutQueue): void {
    if (!isCompoundGroup(g)) return;
    if (this.decided.has(g) || g.effectivePurpose() !== this.purpose) {
      lq.complete(g);
      this.offerForLayout(g.a, lq);
      this.offerForLayout(g.b, lq);
      return;
    }
    lq.offer(g);
  }

  private chooseBestPlacement(lq: LayoutQueue): void {
    let g = lq.poll();
    while (g != null) {
      this.log.send(
        this.log.go()
          ? null
          : "Ordering " +
              g.groupNumber +
              " size=" +
              g.size +
              " links=" +
              g.linkManager.linkCount,
      );
      this.log.send("");
      if (isCompoundGroup(g)) {
        const cg = g;
        this.chooseBestCompoundGroupPlacement(cg);
        lq.complete(cg);
        // Top-down: only after a parent is done do its children enter the queue.
        this.offerForLayout(cg.a, lq);
        this.offerForLayout(cg.b, lq);
      }
      g = lq.poll();
    }
  }

  layout(mr: GroupResult, lq: LayoutQueue, purpose?: LayoutPurpose): void {
    this.purpose = purpose ?? null;
    const g = mr.groups()[Symbol.iterator]().next().value as Group;
    this.offerForLayout(g, lq);
    this.chooseBestPlacement(lq);
  }
}
