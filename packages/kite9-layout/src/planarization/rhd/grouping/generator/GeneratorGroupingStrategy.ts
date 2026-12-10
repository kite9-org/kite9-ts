import type { Direction } from "@kite9/model";
import type { DirectedGroupingStrategy } from "../directed/DirectedGroupingStrategy.js";
import type { Group } from "../basic/group/Group.js";
import type { DirectedMergeState } from "../directed/merge/DirectedMergeState.js";
import type { DirectedMergeOption } from "../directed/merge/DirectedMergeOption.js";

export interface GeneratorGroupingStrategy extends DirectedGroupingStrategy {
  /**
   * Quick compatibility check on two groups to make sure we are comparing like with like
   */
  compatibleMerge(a: Group, b: Group): boolean;

  /**
   * Allows generators to add merge options back to the merge state.
   */
  addMergeOption(
    g1: Group,
    g2: Group,
    alignedGroup: Group | null,
    alignedSide: Direction | null,
    bestPriority: number,
    ms: DirectedMergeState,
  ): void;

  /**
   * Basically the same, but with an already-existing merge option.
   * @return priority
   */
  addMergeOption(mo: DirectedMergeOption, bestPriority: number, ms: DirectedMergeState): number;
}
