import type { DirectedMergeState } from "./merge/DirectedMergeState.js";
import type { DirectedMergeOption } from "./merge/DirectedMergeOption.js";

/**
 * Filter-in merge priority scorer. Returns a finite score only when its
 * predicate holds; otherwise null. Evaluators take the minimum across scorers,
 * short-circuiting by {@link minimumPossibleScore}.
 */
export interface DirectedMergeScorer {
  /** Best (lowest) priority this scorer can ever return (fixed decade). */
  minimumPossibleScore(): number;

  /** Finite priority if this scorer applies; otherwise null. */
  score(mo: DirectedMergeOption, ms: DirectedMergeState): number | null;
}
