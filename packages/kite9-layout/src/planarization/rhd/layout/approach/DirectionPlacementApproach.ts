import type { Layout } from "@kite9/model";
import type { Kite9Log } from "../../../../logging/Kite9Log.js";
import type { CompoundGroup } from "../../grouping/basic/group/CompoundGroup.js";
import { AbstractPlacementApproach } from "./AbstractPlacementApproach.js";
import {
  LEAF_OVERLAP_SKIP_ENABLED,
  type LayerPlacementContext,
  type LayoutSkipReason,
} from "../layer/LayerPlacementContext.js";
import {
  aFirstForLayout,
  isHorizontalLayout,
} from "../layer/layer-functions.js";

/**
 * Scores a compound polarity with {@link evaluateLayout} (layer-span cost).
 * Skips applyLayout when sides share no decision-axis rank. Before
 * CONTAINER_BOUNDS, optional apply is refused only for no 2D leaf overlap.
 * From CONTAINER_BOUNDS, a direction that worsens sibling container overlap
 * is never applied, and a no-leaf-overlap apply is allowed only when the
 * trial reduces those overlaps.
 */
export class DirectionPlacementApproach extends AbstractPlacementApproach {
  /** Crossing cost for this polarity (same as {@link score} when not skipped). */
  exitScore = 0;
  skipped = false;
  skipReason: LayoutSkipReason | null = null;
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
    if (this.aDirection == null) {
      this.skipped = true;
      return;
    }
    const forceAllSides = this.overall.forcesAllSides();
    const gate = this.ctx.allowApplyLayout(
      this.overall,
      this.aDirection,
      forceAllSides,
      false,
    );
    if (!gate.allowed) {
      this.skipped = true;
      this.skipReason = gate.reason;
      this.log.send(
        gate.reason === "worse-container-overlap"
          ? `Layout apply skipped for ${this.aDirection} (worse container overlap)`
          : `Layout apply skipped for ${this.aDirection} (no leaf overlap)`,
      );
      return;
    }
    super.choose();
    this.skipped = false;
    this.skipReason = null;
    this.ctx.applyLayout(this.overall, this.aDirection, forceAllSides);
  }

  /** Evaluate without mutating layout/layers — for recording scores. */
  scoreOnly(): number {
    this.evaluate();
    return this.score;
  }
}
