import type { Direction, Rectangular } from "@kite9/model";
import { kite9Log, type Kite9Log } from "../../../../../logging/Kite9Log.js";
import type { Logable } from "../../../../../logging/Logable.js";
import type { Group } from "../../basic/group/Group.js";
import type { DirectedMergeState } from "../../directed/merge/DirectedMergeState.js";
import type { MergePlane } from "../../directed/merge/MergePlane.js";
import type { GeneratorGroupingStrategy } from "../GeneratorGroupingStrategy.js";
import type { MergeGenerator } from "../MergeGenerator.js";

export abstract class AbstractMergeGenerator implements MergeGenerator, Logable {
  protected log: Kite9Log = kite9Log(this);

  constructor(
    readonly ms: DirectedMergeState,
    readonly grouper: GeneratorGroupingStrategy,
  ) {}

  abstract generate(poll: Group): void;

  addMergeOption(
    g1: Group,
    g2: Group,
    alignedGroup: Group | null,
    alignedSide: Direction | null,
  ): void {
    this.grouper.addMergeOption(g1, g2, alignedGroup, alignedSide, this.getMyBestPriority(), this.ms);
  }

  get prefix(): string {
    return "MG  ";
  }

  get isLoggingEnabled(): boolean {
    return true;
  }

  protected abstract getMyBestPriority(): number;

  containerIsLive(_c: Rectangular, _mp: MergePlane): void {}

  abstract getCode(): string;
}
