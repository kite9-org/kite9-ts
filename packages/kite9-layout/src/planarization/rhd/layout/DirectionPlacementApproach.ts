import { reverseLayout, type Layout } from "@kite9/model";
import type { Kite9Log } from "../../../logging/Kite9Log.js";
import type { CompoundGroup } from "../grouping/basic/group/CompoundGroup.js";
import type { Group } from "../grouping/basic/group/Group.js";
import type { LeafGroup } from "../grouping/basic/group/LeafGroup.js";
import { DirectedLinkManager } from "../grouping/directed/group/DirectedLinkManager.js";
import type { LinkDetail } from "../links/LinkManager.js";
import { AbstractPlacementApproach } from "./AbstractPlacementApproach.js";
import { ExitMatrix } from "./ExitMatrix.js";
import { ExitMatrixEvaluator } from "./ExitMatrixEvaluator.js";
import { InternalMatrix } from "./InternalMatrix.js";
import type { LayerPlacementContext, LayerPos } from "./LayerPlacementContext.js";

/**
 * Scores a compound polarity using ExitMatrix (external overlaps) plus
 * InternalMatrix (A↔B Manhattan distance). Lower is better.
 */
export class DirectionPlacementApproach extends AbstractPlacementApproach {
  readonly ev = new ExitMatrixEvaluator();
  exitScore = 0;
  internalScore = 0;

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
      this.internalScore = 0;
      return;
    }
    const getPos = this.ctx.leafPosForPolarity(this.overall, this.aDirection);
    const aMatrix = this.createExitMatrix(
      this.overall.a,
      this.overall.internalLinkA,
      getPos,
    );
    const bMatrix = this.createExitMatrix(
      this.overall.b,
      this.overall.internalLinkB,
      getPos,
    );
    this.log.send(`A Matrix: ${aMatrix}`);
    this.log.send(`B Matrix: ${bMatrix}`);

    const matrixDirection = reverseLayout(this.aDirection);
    this.exitScore = this.ev.countOverlaps(aMatrix, bMatrix, matrixDirection!);
    this.log.send(`Overlap score: ${this.exitScore}`);

    const internal = this.createInternalMatrix(getPos);
    this.internalScore = internal.total;
    this.log.send(`Internal score: ${this.internalScore} (${internal})`);

    this.score = Math.fround(this.exitScore + this.internalScore);
  }

  override choose(): void {
    super.choose();
    if (this.aDirection != null) {
      this.ctx.applyLayout(this.overall, this.aDirection);
    }
  }

  /** Evaluate without mutating layout/layers — for recording both scores. */
  scoreOnly(): number {
    this.evaluate();
    return this.score;
  }

  private createExitMatrix(
    withGroup: Group,
    ignore: LinkDetail | null,
    getPos: (leaf: LeafGroup) => LayerPos,
  ): ExitMatrix {
    const out = new ExitMatrix();
    withGroup.processAllLeavingLinks(true, DirectedLinkManager.all(), {
      process: (_originatingGroup, _destinationGroup, ld) => {
        if (ld !== ignore) {
          ld.processLowestLevel({
            process: (originatingGroup, destinationGroup, ld2) => {
              out.addLink(originatingGroup, destinationGroup, ld2, getPos);
            },
          });
        }
      },
    });
    return out;
  }

  /**
   * Score the A↔B internal links ExitMatrix skips.
   * Use internalLinkA only — B is the same connections from the other end.
   */
  private createInternalMatrix(
    getPos: (leaf: LeafGroup) => LayerPos,
  ): InternalMatrix {
    const out = new InternalMatrix();
    const ld = this.overall.internalLinkA ?? this.overall.internalLinkB;
    if (ld != null) {
      ld.processLowestLevel({
        process: (originatingGroup, destinationGroup, ld2) => {
          out.addLink(originatingGroup, destinationGroup, ld2, getPos);
        },
      });
    }
    return out;
  }
}
