import type { Layout } from "@kite9/model";
import { RelativeSide, type ExitMatrix } from "./ExitMatrix.js";

const f = Math.fround;
const STRAIGHT_VS_CORNER_COST = f(0.5);

/**
 * Overlap-count heuristic for choosing layer polarity (natural vs reverse).
 */
export class ExitMatrixEvaluator {
  /** Likely crossings due to this arrangement (overlap counts only). */
  countOverlaps(
    aMatrix: ExitMatrix,
    bMatrix: ExitMatrix,
    aDirection: Layout,
  ): number {
    const sideA = this.sumOneSide(aMatrix, bMatrix, aDirection, -1);
    const sideB = this.sumOneSide(aMatrix, bMatrix, aDirection, +1);
    return f(sideA + sideB);
  }

  /**
   * Cost on one side from leaving edges crossing one another.
   */
  private sumOneSide(
    aMatrix: ExitMatrix,
    bMatrix: ExitMatrix,
    ad: Layout,
    rank: number,
  ): number {
    const bFacing = bMatrix.getLinkCount(ad, RelativeSide.FACING, rank);
    const aMid = aMatrix.getLinkCount(ad, RelativeSide.MIDDLE, rank);
    const bMid = bMatrix.getLinkCount(ad, RelativeSide.MIDDLE, rank);
    const aOpp = aMatrix.getLinkCount(ad, RelativeSide.OPPOSITE, rank);
    const cornerCross = f(bFacing * aOpp);
    const midCrossB = f(f(aOpp * bMid) * STRAIGHT_VS_CORNER_COST);
    const midCrossA = f(f(bFacing * aMid) * STRAIGHT_VS_CORNER_COST);
    return f(f(cornerCross + midCrossB) + midCrossA);
  }
}
