import type { Direction } from "@kite9/model";
import type { Group } from "../basic/group/Group.js";
import type { MergePlane } from "./MergePlane.js";
import type { DirectedMergeState } from "./merge/DirectedMergeState.js";

/**
 * Filter-in merge priority scorer. Returns a finite score only when its
 * predicate holds; otherwise null. Evaluators take the minimum across scorers,
 * short-circuiting by {@link minimumPossibleScore}.
 */
export interface MergeScorer {
  /** Best (lowest) priority this scorer can ever return (fixed decade). */
  minimumPossibleScore(): number;

  /** Finite priority if this scorer applies; otherwise null. */
  score(
    a: Group,
    b: Group,
    ms: DirectedMergeState,
    alignedGroup: Group | null,
    alignedSide: Direction | null,
    mp: MergePlane,
    horizontalMergesFirst: boolean,
  ): number | null;
}
