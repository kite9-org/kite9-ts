import type { Layout } from "@kite9/model";
import type { Kite9Log } from "../../../../logging/Kite9Log.js";
import {
  LayoutSetPoint,
  type CompoundGroup,
} from "../../grouping/basic/group/CompoundGroup.js";
import { AbstractPlacementApproach } from "./AbstractPlacementApproach.js";
import {
  LEAF_OVERLAP_SKIP_ENABLED,
  type LayerPlacementContext,
} from "../layer/LayerPlacementContext.js";
import {
  aFirstForLayout,
  isHorizontalLayout,
} from "../layer/layer-functions.js";

/**
 * Scores a compound polarity with {@link evaluateLayout} (layer-span cost).
 * Skips applyLayout when sides share no decision-axis rank, and also when
 * they share no 2D cell if {@link LEAF_OVERLAP_SKIP_ENABLED} is true.
 * {@link LayoutSetPoint.AXIS_FORCED} always applies.
 */
export class DirectionPlacementApproach extends AbstractPlacementApproach {
  /** Crossing cost for this polarity (same as {@link score} when not skipped). */
  exitScore = 0;
  skipped = false;
  rankStart: number | null = null;
  rankEnd: number | null = null;

  constructor(
    log: Kite9Log,
    aDirection: Layout | null,
    overall: CompoundGroup,
    readonly ctx: LayerPlacementContext,
    natural: boolean,
  ) {
    super(log, aDirection, overall, natural);
  }

  evaluate(): void {
    if (this.aDirection == null) {
      this.score = 0;
      this.exitScore = 0;
      this.skipped = true;
      this.rankStart = null;
      this.rankEnd = null;
      return;
    }
    const overlap = this.ctx.countLeafOverlap(this.overall, this.aDirection);
    const horizontal = isHorizontalLayout(this.aDirection);
    const result = this.ctx.evaluateCompound(this.overall, horizontal);
    this.rankStart = result.start;
    this.rankEnd = result.end;
    const skipOverlap = LEAF_OVERLAP_SKIP_ENABLED && overlap === 0;
    if (skipOverlap || result.skipped) {
      this.skipped = true;
      this.score = 0;
      this.exitScore = 0;
      this.log.send(
        skipOverlap
          ? `LayoutEvaluator skipped (no 2D overlap) for ${this.aDirection}`
          : `LayoutEvaluator skipped (no shared rank) for ${this.aDirection}`,
      );
      return;
    }
    this.skipped = false;
    const aFirst = aFirstForLayout(this.aDirection);
    const cost = aFirst ? result.aFirstScore : result.bFirstScore;
    this.exitScore = cost;
    this.score = cost;
    this.log.send(
      `LayoutEvaluator ${this.aDirection}: start=${result.start} end=${result.end} ` +
        `aFirst=${result.aFirstScore} bFirst=${result.bFirstScore} → ${cost}`,
    );
  }

  override choose(): void {
    // Capture before setLayout upgrades AXIS_FORCED → PLACEMENT_APPROACH.
    const forceAllSides =
      this.overall.getLayoutSetPoint() === LayoutSetPoint.AXIS_FORCED;
    super.choose();
    if (this.aDirection != null && (!this.skipped || forceAllSides)) {
      this.ctx.applyLayout(this.overall, this.aDirection, forceAllSides);
    }
  }

  /** Evaluate without mutating layout/layers — for recording scores. */
  scoreOnly(): number {
    this.evaluate();
    return this.score;
  }
}
