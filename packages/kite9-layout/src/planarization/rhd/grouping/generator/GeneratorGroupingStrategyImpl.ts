import type { DiagramElement, Direction, Rectangular } from "@kite9/model";
import type { DiagramElementFactory } from "../../../../common/elements/factory/DiagramElementFactory.js";
import type { ContradictionHandler } from "../../links/ContradictionHandler.js";
import type { GroupResult } from "../GroupResult.js";
import { AbstractBasicGroupingStrategy } from "../basic/AbstractBasicGroupingStrategy.js";
import type { CompoundGroup } from "../basic/group/CompoundGroup.js";
import type { Group } from "../basic/group/Group.js";
import type { DirectedMergeState } from "../directed/merge/DirectedMergeState.js";
import { MergeKey } from "../basic/merge/MergeKey.js";
import { AbstractDirectedGroupingStrategy } from "../directed/AbstractDirectedGroupingStrategy.js";
import type { MergePlane } from "../directed/merge/MergePlane.js";
import { DirectedMergeOption } from "../directed/merge/DirectedMergeOption.js";
import { DirectedGroupAxis } from "../directed/group/DirectedGroupAxis.js";
import { AxisAlignedMergeGenerator } from "./generators/AxisAlignedMergeGenerator.js";
import {
  AxisCombineMergeGenerator,
  findAxisCombinePartner,
} from "./generators/AxisCombineMergeGenerator.js";
import { AxisNeighbourMergeGenerator } from "./generators/AxisNeighbourMergeGenerator.js";
import { AxisSingleMergeGenerator } from "./generators/AxisSingleMergeGenerator.js";
import { ContainerCompletionGenerator } from "./generators/ContainerCompletionGenerator.js";
import { ContainerDirectedMergeGenerator } from "./generators/ContainerDirectedMergeGenerator.js";
import { ContainerUndirectedAlignedMergeGenerator } from "./generators/ContainerUndirectedAlignedMergeGenerator.js";
import { ContainerUndirectedLinkedMergeGenerator } from "./generators/ContainerUndirectedLinkedMergeGenerator.js";
import { ContainerUndirectedNeighbourMergeGenerator } from "./generators/ContainerUndirectedNeighbourMergeGenerator.js";
import type { GeneratorGroupingStrategy } from "./GeneratorGroupingStrategy.js";
import { PerpendicularAlignedMergeGenerator } from "./generators/PerpendicularAlignedMergeGenerator.js";
import { PerpendicularDirectedMergeGenerator } from "./generators/PerpendicularDirectedMergeGenerator.js";
import { GeneratorMergeState } from "./merge/GeneratorMergeState.js";

enum Change {
  NO_CHANGE,
  CHANGED,
  DISCARD,
}

/**
 * This contains the mechanism for creating merge options from generators.
 *
 * The general approach is to generate as few merge options as possible.  This is done by asking each
 * generator to create legal merge options.  Should a generator create a legal option, we stop
 * and process the merges from it.
 *
 * @author robmoffat
 */
export class GeneratorGroupingStrategyImpl
  extends AbstractDirectedGroupingStrategy
  implements GeneratorGroupingStrategy
{
  constructor(
    top: DiagramElement,
    elements: number,
    ch: ContradictionHandler,
    ef: DiagramElementFactory<unknown>,
  ) {
    super(top, elements, ch, ef, new GeneratorMergeState(ch, elements));
  }

  addMergeOption(
    g1: Group,
    g2: Group,
    alignedGroup: Group | null,
    alignedSide: Direction | null,
    bestPriority: number,
    ms: DirectedMergeState,
  ): void;
  addMergeOption(mo: DirectedMergeOption, bestPriority: number, ms: DirectedMergeState): number;
  addMergeOption(...args: unknown[]): number | void {
    if (args.length === 3) {
      return this.addExistingMergeOption(
        args[0] as DirectedMergeOption,
        args[1] as number,
        args[2] as DirectedMergeState,
      );
    }
    const [g1, g2, alignedGroupIn, alignedSide, bestPriority, ms] = args as [
      Group,
      Group,
      Group | null,
      Direction | null,
      number,
      DirectedMergeState,
    ];
    const mk = new MergeKey(g1, g2);
    const best = ms.getBestOption(mk);
    if (best != null && best.priority <= bestPriority) {
      // we already have this option with at least as good a priority.
      return;
    }
    const alignedGroup =
      alignedGroupIn != null ? this.getWorkingGroup(alignedGroupIn) : null;
    const mo = new DirectedMergeOption(
      g1,
      g2,
      ms.nextMergeOptionNumber(),
      AbstractBasicGroupingStrategy.ILLEGAL_PRIORITY,
      alignedGroup,
      alignedSide,
    );
    const p = this.scoreMergeOption(mo, ms);
    if (p !== AbstractBasicGroupingStrategy.INVALID_MERGE) {
      mo.resetPriority(p);
      mo.calculateMergeOptionMetrics(ms);
      const added = ms.addOption(mo);
      if (added) {
        this.log.send(this.log.go() ? null : `Added Merge Option: ${mo}`);
      }
    }
  }

  private addExistingMergeOption(
    mo: DirectedMergeOption,
    bestPriority: number,
    ms: DirectedMergeState,
  ): number {
    const mk = mo.mk;
    const best = ms.getBestOption(mk);
    if (best != null && best.priority <= bestPriority) {
      // we already have this option with at least as good a priority.
      return best.priority;
    }
    const c = this.updateMergeOption(mo, ms);
    if (c === Change.DISCARD) {
      return AbstractBasicGroupingStrategy.INVALID_MERGE;
    }
    const p = this.scoreMergeOption(mo, ms);
    if (p !== AbstractBasicGroupingStrategy.INVALID_MERGE) {
      mo.resetPriority(p);
      mo.calculateMergeOptionMetrics(ms);
      const added = ms.addOption(mo);
      if (added) {
        this.log.send(this.log.go() ? null : `Added Merge Option: ${mo}`);
      }
    }
    return p;
  }

  /**
   * Add MergeOptions to the queue for a given group.
   */
  createMergeOptions(ms: DirectedMergeState): void {
    const gms = ms as GeneratorMergeState;
    let next = gms.nextLiveGroup();
    while (next != null) {
      this.log.send("Merge options for:" + next);
      for (const strat of gms.generators) {
        strat.generate(next);
      }
      next = gms.nextLiveGroup();
    }
  }

  group(): GroupResult {
    const ms = this.ms;
    this.setupMergeState(ms);
    this.preMergeInitialisation(ms);
    while (ms.groupsCount() > 1) {
      this.createMergeOptions(ms);
      if (!ms.hasRemainingMergeOptions()) {
        this.log.send("Groups:", ms.groups());
        throw new Error(
          `No remaining merge options with ${ms.groupsCount()} live groups`,
        );
      }
      try {
        const next = ms.nextMergeOption();
        if (next == null) continue;
        if (!(next instanceof DirectedMergeOption)) {
          throw new Error(`Expected DirectedMergeOption, got ${next}`);
        }
        const mo = next;
        const beforePri = mo.priority;
        const beforeKey = `${mo.mk.a.groupNumber},${mo.mk.b.groupNumber}`;
        const c = this.updateMergeOption(mo, ms);
        if (c === Change.DISCARD) {
          this.log.send(
            this.log.go()
              ? null
              : `Polled discard: [DMO: ${mo.number} ${beforeKey}→discard] was p=${beforePri}`,
          );
        } else if (c === Change.CHANGED || c === Change.NO_CHANGE) {
          const afterKey = `${mo.mk.a.groupNumber},${mo.mk.b.groupNumber}`;
          const p = this.scoreMergeOption(mo, ms);
          if (p === AbstractBasicGroupingStrategy.INVALID_MERGE) {
            this.log.send(
              this.log.go()
                ? null
                : `Polled invalid: [DMO: ${mo.number} ${beforeKey}${c === Change.CHANGED ? `→${afterKey}` : ""}] was p=${beforePri} change=${Change[c]}`,
            );
          } else if (p !== mo.priority || c === Change.CHANGED) {
            // poke it back in to use in desperation
            this.log.send(
              this.log.go()
                ? null
                : `Polled poke-back: [DMO: ${mo.number} ${beforeKey}${c === Change.CHANGED ? `→${afterKey}` : ""}] p=${beforePri}→${p} change=${Change[c]}`,
            );
            mo.resetPriority(p);
            mo.calculateMergeOptionMetrics(ms);
            ms.addOption(mo);
          } else {
            if (p === AbstractBasicGroupingStrategy.ILLEGAL_PRIORITY) {
              this.log.error(`Inserting with Illegal: ${mo}`);
            }
            this.performMerge(ms, mo);
          }
        }
      } catch (e) {
        this.log.send("Groups:", ms.groups());
        throw e;
      }
    }
    return ms;
  }

  /**
   * This is called when a merge option changes because groups within it have already
   * been merged.
   */
  private updateMergeOption(mo: DirectedMergeOption, _ms: DirectedMergeState): Change {
    const a = this.getWorkingGroup(mo.mk.a);
    const b = this.getWorkingGroup(mo.mk.b);
    const alignedGroup = this.getWorkingGroup(mo.alignedGroup);
    if (a !== b && a !== alignedGroup && b !== alignedGroup) {
      if (a !== mo.mk.a || b !== mo.mk.b || alignedGroup !== mo.alignedGroup) {
        mo.mk = new MergeKey(a!, b!);
        mo.alignedGroup = alignedGroup;
        return Change.CHANGED;
      } else {
        return Change.NO_CHANGE;
      }
    } else {
      return Change.DISCARD;
    }
  }

  protected override introduceCombinedGroup(ms: DirectedMergeState, combined: CompoundGroup): void {
    combined.log(this.log);
    ms.addLiveGroup(combined);
  }

  protected override doCompoundGroupInsertion(
    ms: DirectedMergeState,
    combined: CompoundGroup,
    skipContainerCompletionCheck: boolean,
  ): void {
    super.doCompoundGroupInsertion(ms, combined, skipContainerCompletionCheck);
    // Absorbing directed work can newly unlock X∪Y twins that were already live.
    this.requeueAxisCombineCandidates(ms);
  }

  /** Re-poll live groups that now have an axis-combine partner so AxisCombine can propose. */
  private requeueAxisCombineCandidates(ms: DirectedMergeState): void {
    for (const g of [...ms.groups()]) {
      if (findAxisCombinePartner(ms, g) != null) {
        ms.addLiveGroup(g);
      }
    }
  }

  compatibleMerge(a: Group, b: Group): boolean {
    return DirectedGroupAxis.compatibleNeighbour(a, b);
  }

  protected setupMergeState(bms: DirectedMergeState): void {
    const ms = bms as GeneratorMergeState;

    // axis merges take priority over everything else
    ms.generators.push(new AxisSingleMergeGenerator(ms, this));
    ms.generators.push(new AxisAlignedMergeGenerator(ms, this));
    ms.generators.push(new AxisNeighbourMergeGenerator(ms, this));

    // perpendicular, undirected, in-container merges
    ms.generators.push(new ContainerUndirectedLinkedMergeGenerator(ms, this));
    ms.generators.push(new ContainerUndirectedAlignedMergeGenerator(ms, this));
    ms.generators.push(new ContainerDirectedMergeGenerator(ms, this));
    ms.generators.push(new ContainerCompletionGenerator(ms, this));
    ms.generators.push(new ContainerUndirectedNeighbourMergeGenerator(ms, this));

    // perpendicular, directed, in & out of container merges
    ms.generators.push(new PerpendicularAlignedMergeGenerator(ms, this));
    ms.generators.push(new PerpendicularDirectedMergeGenerator(ms, this));

    // X∪Y NON-LAYOUT after directed/perp (priority AXIS_COMBINE)
    ms.generators.push(new AxisCombineMergeGenerator(ms, this));
  }

  override startContainerMerge(ms: DirectedMergeState, c: Rectangular, mp: MergePlane): void {
    super.startContainerMerge(ms, c, mp);
    for (const gen of (ms as GeneratorMergeState).generators) {
      gen.containerIsLive(c, mp);
    }
  }
}
