import { Direction } from "@kite9/model";
import type { Group } from "../../basic/group/Group.js";
import type { DirectedMergeState } from "../../directed/merge/DirectedMergeState.js";
import { MergePlane } from "../../directed/merge/MergePlane.js";
import { DirectedGroupAxis } from "../../directed/group/DirectedGroupAxis.js";
import type { DirectedLinkManager } from "../../directed/group/DirectedLinkManager.js";
import { AbstractMergeGenerator } from "./AbstractMergeGenerator.js";
import type { GeneratorGroupingStrategy } from "../GeneratorGroupingStrategy.js";
import { AXIS_SINGLE_NEIGHBOUR } from "../../directed/merge/priorities.js";

/**
 * Mutual single directed merge along the axis: A has exactly one directed partner in
 * direction *d*, and that partner’s only reverse partner is A. Can span containers.
 * Highest priority ({@link AXIS_SINGLE_NEIGHBOUR}).
 *
 * @author robmoffat
 */
export class AxisSingleMergeGenerator extends AbstractMergeGenerator {
  constructor(ms: DirectedMergeState, grouper: GeneratorGroupingStrategy) {
    super(ms, grouper);
  }

  generate(poll: Group): void {
    this.log.send(this.log.go() ? null : "Generating " + this.getCode() + " options for " + poll);
    const state = DirectedGroupAxis.getState(poll);
    if (state === MergePlane.X_FIRST_MERGE || state === MergePlane.UNDIRECTED) {
      // horizontal merges
      this.generateMergesInDirection(poll, this.ms, Direction.RIGHT, MergePlane.X_FIRST_MERGE);
      this.generateMergesInDirection(poll, this.ms, Direction.LEFT, MergePlane.X_FIRST_MERGE);
    }
    if (state === MergePlane.Y_FIRST_MERGE || state === MergePlane.UNDIRECTED) {
      // vertical merges
      this.generateMergesInDirection(poll, this.ms, Direction.DOWN, MergePlane.Y_FIRST_MERGE);
      this.generateMergesInDirection(poll, this.ms, Direction.UP, MergePlane.Y_FIRST_MERGE);
    }
  }

  private generateMergesInDirection(
    poll: Group,
    ms: DirectedMergeState,
    d: Direction,
    mp: MergePlane,
  ): void {
    const dlm = poll.linkManager as DirectedLinkManager;
    const right = dlm.getSingleDirectedMergeOption(d, mp, ms, false);
    if (right != null) {
      this.addMergeOption(poll, right, null, null);
    }
  }

  protected override getMyBestPriority(): number {
    return AXIS_SINGLE_NEIGHBOUR;
  }

  override getCode(): string {
    return "AxisSingle";
  }
}
