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
  /** Compounds already decided in {@link applyDecidedConstraints} (skip queue). */
  private readonly decided: ReadonlySet<CompoundGroup>;

  constructor(
    readonly ctx: LayerPlacementContext,
    decided: readonly CompoundGroup[] = [],
  ) {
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
    // layout+aligned only — do not use merge-plane isHorizontal / isVertical.
    // null+!aligned → four-way; H/V → that axis only (aligned or not).
    const canBeHoriz = ld == null || ld === Layout.HORIZONTAL;
    const canBeVert = ld == null || ld === Layout.VERTICAL;
    const canDecideLayout = canBeHoriz || canBeVert;

    this.log.send("Group A: " + gg.a);
    this.log.send("Group B: " + gg.b);

    if (ld == null && gg.getLayoutSetPoint() === LayoutSetPoint.FIXED_ON_CREATION) {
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

  private commitDirected(gg: CompoundGroup, layout: Layout): void {
    const natural = layout;
    const reversed = reverseLayout(layout)!;
    const scoredNatural = this.scoreCandidate(gg, natural, true);
    const scoredReversed = this.scoreCandidate(gg, reversed, false);
    const leafOverlap = this.ctx.countLeafOverlap(gg, layout);
    const columnOverlap = this.ctx.countColumnOverlap(gg);
    const forceApply =
      gg.getLayoutSetPoint() === LayoutSetPoint.FIXED_ON_CREATION;
    const skipApply =
      !forceApply && (leafOverlap === 0 || scoredNatural.skipped);
    const options: PlacementLayerOption[] = [
      {
        layout: String(natural),
        score: scoredNatural.score,
        exitScore: scoredNatural.exitScore,
        ...(skipApply || scoredNatural.skipped ? { skipped: true } : {}),
      },
      {
        layout: String(reversed),
        score: scoredReversed.score,
        exitScore: scoredReversed.exitScore,
        ...(skipApply || scoredReversed.skipped ? { skipped: true } : {}),
      },
    ];
    const axis = isHorizontalLayout(layout) ? "H" : "V";
    const sideLabels = this.sideLayerLabels(gg, options);
    if (!skipApply) {
      this.ctx.applyLayout(gg, layout, forceApply);
    }
    this.ctx.recordDecision({
      groupNumber: gg.groupNumber,
      axis,
      chosen: String(layout),
      options,
      ...sideLabels,
      layoutSetPoint: gg.getLayoutSetPoint() ?? LayoutSetPoint.FIXED_ON_CREATION,
      networkSize: null,
      groupSize: gg.size,
      leafOverlap,
      columnOverlap,
      layoutSkipped: skipApply,
      rankStart: scoredNatural.rankStart,
      rankEnd: scoredNatural.rankEnd,
    });
    this.log.send(
      skipApply
        ? `Group layout = ${layout} (prescribed, skipped — no overlap)`
        : `Group layout = ${layout} (prescribed)`,
    );
  }

  private recordAndChoose(
    gg: CompoundGroup,
    scored: ScoredCandidate[],
    best: ScoredCandidate,
  ): void {
    const forceApply =
      gg.getLayoutSetPoint() === LayoutSetPoint.AXIS_FORCED;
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
    const sideLabels = this.sideLayerLabels(gg, options);
    // AXIS_FORCED: always apply even when evaluator skipped (no 2D overlap).
    best.approach.choose();
    // poll() stamps NetworkedItem.size onto linkManager.linkCount.
    // choose() may have upgraded set-point to PLACEMENT_APPROACH.
    this.ctx.recordDecision({
      groupNumber: gg.groupNumber,
      axis,
      chosen: String(chosen),
      options,
      ...sideLabels,
      layoutSetPoint:
        gg.getLayoutSetPoint() ?? LayoutSetPoint.PLACEMENT_APPROACH,
      networkSize: gg.linkManager.linkCount,
      groupSize: gg.size,
      leafOverlap,
      columnOverlap,
      layoutSkipped: forceApply ? false : best.skipped,
      rankStart: best.rankStart,
      rankEnd: best.rankEnd,
    });
  }

  /**
   * Side layer columns for each axis present in the scored options
   * (H-only → A(h)/B(h); V-only → A(v)/B(v); four-way → all four).
   */
  private sideLayerLabels(
    gg: CompoundGroup,
    options: PlacementLayerOption[],
  ): {
    aHLabel: string;
    aVLabel: string;
    bHLabel: string;
    bVLabel: string;
  } {
    let showH = false;
    let showV = false;
    for (const o of options) {
      if (o.layout === Layout.LEFT || o.layout === Layout.RIGHT) showH = true;
      if (o.layout === Layout.UP || o.layout === Layout.DOWN) showV = true;
    }
    return {
      aHLabel: showH ? this.ctx.sideContentsLabel(gg.a, true) : "",
      bHLabel: showH ? this.ctx.sideContentsLabel(gg.b, true) : "",
      aVLabel: showV ? this.ctx.sideContentsLabel(gg.a, false) : "",
      bVLabel: showV ? this.ctx.sideContentsLabel(gg.b, false) : "",
    };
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
   * Queue a compound for polarity, or complete ones already decided in step 2
   * and still offer their children so open axis-only descendants can be scored.
   */
  private offerForLayout(g: Group, lq: LayoutQueue): void {
    if (!isCompoundGroup(g)) return;
    if (this.decided.has(g)) {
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

  layout(mr: GroupResult, lq: LayoutQueue): void {
    const g = mr.groups()[Symbol.iterator]().next().value as Group;
    this.offerForLayout(g, lq);
    this.chooseBestPlacement(lq);
  }
}
