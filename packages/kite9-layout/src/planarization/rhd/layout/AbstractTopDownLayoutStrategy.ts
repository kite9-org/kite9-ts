import {
  Layout,
  reverseLayout,
  rotateLayoutAntiClockwise,
  rotateLayoutClockwise,
  type PlacementLayerOption,
} from "@kite9/model";
import {
  compareEitherXBounds,
  compareEitherYBounds,
} from "../../../common/hints/DistanceFunctions.js";
import { kite9Log, type Kite9Log } from "../../../logging/Kite9Log.js";
import type { Logable } from "../../../logging/Logable.js";
import { LogicException } from "../../../logging/LogicException.js";
import type { GroupResult } from "../grouping/GroupResult.js";
import {
  LayoutSetPoint,
  type CompoundGroup,
} from "../grouping/basic/group/CompoundGroup.js";
import { isCompoundGroup, type Group } from "../grouping/basic/group/Group.js";
import type { LayoutQueue } from "./LayoutQueue.js";
import type { LayoutStrategy } from "./LayoutStrategy.js";
import type { PlacementApproach } from "./PlacementApproach.js";
import { DirectionPlacementApproach } from "./DirectionPlacementApproach.js";
import {
  isDirectedLayout,
  isHorizontalLayout,
  type LayerPlacementContext,
} from "./LayerPlacementContext.js";

/**
 * True when polarity is still open (null / HORIZONTAL / VERTICAL).
 * Driven by layout+aligned only — ignore merge-plane axis.
 * Axis-combine compounds stamp null+ON_CREATION and need no decision.
 */
function needsQueueDecision(g: CompoundGroup): boolean {
  const ld = g.layout;
  if (ld == null && g.getLayoutSetPoint() === LayoutSetPoint.ON_CREATION) {
    return false;
  }
  if (ld != null && isDirectedLayout(ld) && g.aligned) return false;
  return ld == null || ld === Layout.HORIZONTAL || ld === Layout.VERTICAL;
}

const TOLERANCE = 0.0000001;

type ScoredCandidate = {
  layout: Layout;
  approach: PlacementApproach;
  score: number;
  exitScore: number;
  internalScore: number;
  natural: boolean;
  leafOverlap: number;
};

/**
 * Top-down layout via {@link MostNetworkedFirstLayoutQueue}, deciding polarity
 * on either axis and applying {@link Layer} constraints.
 */
export abstract class AbstractTopDownLayoutStrategy implements LayoutStrategy, Logable {
  log: Kite9Log = kite9Log(this);

  /** Compounds whose directed ON_CREATION layout was applied in phase 1. */
  private readonly prescribedDone = new Set<number>();

  constructor(readonly ctx: LayerPlacementContext) {}

  get prefix(): string {
    return "TDLS";
  }

  get isLoggingEnabled(): boolean {
    return true;
  }

  /**
   * Phase 1: bottom-up apply every aligned+directed layout (ON_CREATION)
   * so layer constraints exist before the priority queue decides remaining
   * polarities. Aligned compounds are what allow layer creation.
   */
  private applyPrescribedLayouts(g: Group): void {
    if (!isCompoundGroup(g)) return;
    this.applyPrescribedLayouts(g.a);
    this.applyPrescribedLayouts(g.b);
    const ld = g.layout;
    if (
      g.aligned &&
      ld != null &&
      isDirectedLayout(ld) &&
      !this.prescribedDone.has(g.groupNumber)
    ) {
      this.commitDirected(g, ld);
      this.prescribedDone.add(g.groupNumber);
    }
  }

  private chooseBestCompoundGroupPlacement(gg: CompoundGroup): void {
    const ld = gg.layout;
    // layout+aligned only — do not use merge-plane isHorizontal / isVertical.
    // null+!aligned → four-way; H/V+aligned → that axis only.
    const canBeHoriz = ld == null || ld === Layout.HORIZONTAL;
    const canBeVert = ld == null || ld === Layout.VERTICAL;
    const canDecideLayout = canBeHoriz || canBeVert;

    this.log.send("Group A: " + gg.a);
    this.log.send("Group B: " + gg.b);

    if (ld == null && gg.getLayoutSetPoint() === LayoutSetPoint.ON_CREATION) {
      // Axis-combine / NON-LAYOUT: no polarity.
      this.log.send(`Group layout = null (prescribed, done, non-layout)`);
      return;
    }

    if (gg.aligned && ld != null && isDirectedLayout(ld)) {
      // Phase 1 already applied these; queue only needs to recurse children.
      this.log.send(`Group layout = ${ld} (prescribed, done, aligned)`);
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
    const exitScore =
      approach instanceof DirectionPlacementApproach ? approach.exitScore : 0;
    const internalScore =
      approach instanceof DirectionPlacementApproach
        ? approach.internalScore
        : 0;
    this.log.send(
      this.log.go()
        ? null
        : `${gg.groupNumber} going ${layout}  score: ${approach.score} (exit=${exitScore} internal=${internalScore})`,
    );
    return {
      layout,
      approach,
      score: approach.score,
      exitScore,
      internalScore,
      natural,
      leafOverlap: this.ctx.countLeafOverlap(gg, layout),
    };
  }

  /** Lower combined score wins; on a tie prefer higher leafOverlap, then natural. */
  private pickBest(scored: ScoredCandidate[]): ScoredCandidate {
    let best = scored[0]!;
    for (let i = 1; i < scored.length; i++) {
      const next = scored[i]!;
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

  private commitDirected(gg: CompoundGroup, layout: Layout): void {
    const natural = layout;
    const reversed = reverseLayout(layout)!;
    const options: PlacementLayerOption[] = [
      this.scorePolarityOption(gg, natural),
      this.scorePolarityOption(gg, reversed),
    ];
    const leafOverlap = this.ctx.countLeafOverlap(gg, layout);
    const aLabel = this.ctx.sideContentsLabel(gg.a, layout);
    const bLabel = this.ctx.sideContentsLabel(gg.b, layout);
    this.ctx.applyLayout(gg, layout);
    this.ctx.recordDecision({
      groupNumber: gg.groupNumber,
      axis: isHorizontalLayout(layout) ? "H" : "V",
      chosen: String(layout),
      options,
      aLabel,
      bLabel,
      layoutSetPoint: gg.getLayoutSetPoint() ?? LayoutSetPoint.ON_CREATION,
      networkSize: null,
      groupSize: gg.size,
      leafOverlap,
    });
    this.log.send(`Group layout = ${layout} (prescribed)`);
  }

  private recordAndChoose(
    gg: CompoundGroup,
    scored: ScoredCandidate[],
    best: ScoredCandidate,
  ): void {
    const options: PlacementLayerOption[] = scored.map((c) => ({
      layout: String(c.layout),
      score: c.score,
      exitScore: c.exitScore,
      internalScore: c.internalScore,
    }));
    const chosen = best.layout;
    const leafOverlap = best.leafOverlap;
    const aLabel = this.ctx.sideContentsLabel(gg.a, chosen);
    const bLabel = this.ctx.sideContentsLabel(gg.b, chosen);
    best.approach.choose();
    // poll() stamps NetworkedItem.size onto linkManager.linkCount.
    this.ctx.recordDecision({
      groupNumber: gg.groupNumber,
      axis: isHorizontalLayout(chosen) ? "H" : "V",
      chosen: String(chosen),
      options,
      aLabel,
      bLabel,
      layoutSetPoint:
        gg.getLayoutSetPoint() ?? LayoutSetPoint.PLACEMENT_APPROACH,
      networkSize: gg.linkManager.linkCount,
      groupSize: gg.size,
      leafOverlap,
    });
  }

  private scorePolarityOption(
    gg: CompoundGroup,
    layout: Layout,
  ): PlacementLayerOption {
    const approach = this.createPlacementApproach(gg, layout, true);
    if (approach instanceof DirectionPlacementApproach) {
      approach.scoreOnly();
      return {
        layout: String(layout),
        score: approach.score,
        exitScore: approach.exitScore,
        internalScore: approach.internalScore,
      };
    }
    approach.evaluate();
    return { layout: String(layout), score: approach.score };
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
    let bx: number | null = null;
    let by: number | null = null;
    let out: Layout | null = null;
    const a = gg.a;
    const b = gg.b;
    if (setVert) {
      if (prescribed === Layout.VERTICAL) {
        return this.getVerticalOrdinalLayout(a, b);
      } else if (prescribed == null) {
        by = compareEitherYBounds(a.hints, b.hints);
        out = this.getVerticalOrdinalLayout(a, b);
      }
    }
    if (setHoriz) {
      if (prescribed === Layout.HORIZONTAL) {
        return this.getHorizontalOrdinalLayout(a, b);
      } else if (prescribed == null) {
        bx = compareEitherXBounds(a.hints, b.hints);
        out = this.getHorizontalOrdinalLayout(a, b);
      }
    }
    if (bx != null) {
      if (bx === 1) {
        return Layout.LEFT;
      } else if (bx === -1) {
        return Layout.RIGHT;
      }
    }
    if (by != null) {
      if (by === 1) {
        return Layout.UP;
      } else if (by === -1) {
        return Layout.DOWN;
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
   * If the score winner cannot add layer constraints, prefer the best-scoring
   * candidate that still can (among all four attempts).
   */
  private preferApplicable(
    gg: CompoundGroup,
    best: ScoredCandidate,
    scored: ScoredCandidate[],
  ): ScoredCandidate {
    if (this.ctx.countApplicable(gg, best.layout) > 0) return best;
    let alt: ScoredCandidate | null = null;
    for (const c of scored) {
      if (c === best) continue;
      if (this.ctx.countApplicable(gg, c.layout) === 0) continue;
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
   * Mark compounds that will not take a queue decision as completed so their
   * children can become ready together (both H and V axis trees).
   */
  private markSettledCompounds(g: Group, lq: LayoutQueue): void {
    if (!isCompoundGroup(g)) return;
    this.markSettledCompounds(g.a, lq);
    this.markSettledCompounds(g.b, lq);
    if (!needsQueueDecision(g)) {
      lq.markCompleted(g);
    }
  }

  /** Offer every undecided compound whose parents are already settled. */
  private offerReadyUndecided(g: Group, lq: LayoutQueue): void {
    if (!isCompoundGroup(g)) return;
    if (needsQueueDecision(g)) {
      lq.offer(g);
    }
    this.offerReadyUndecided(g.a, lq);
    this.offerReadyUndecided(g.b, lq);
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
        lq.offer(cg.a);
        lq.offer(cg.b);
      }
      g = lq.poll();
    }
  }

  layout(mr: GroupResult, lq: LayoutQueue): void {
    const g = mr.groups()[Symbol.iterator]().next().value as Group;
    this.prescribedDone.clear();
    this.applyPrescribedLayouts(g);
    // Settle prescribed parents, then seed all ready undecided compounds so
    // H and V branches compete by network → size → number.
    this.markSettledCompounds(g, lq);
    this.offerReadyUndecided(g, lq);
    this.chooseBestPlacement(lq);
  }
}
