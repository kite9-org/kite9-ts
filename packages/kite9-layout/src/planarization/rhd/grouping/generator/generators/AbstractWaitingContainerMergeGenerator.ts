import type { Direction, Rectangular } from "@kite9/model";
import { LogicException } from "../../../../../logging/LogicException.js";
import type { Group } from "../../basic/group/Group.js";
import type { DirectedMergeState } from "../../directed/merge/DirectedMergeState.js";
import {
  createDirectedMergeOption,
  type DirectedMergeOption,
} from "../../directed/merge/DirectedMergeOption.js";
import { MergePlane } from "../../directed/merge/MergePlane.js";
import { DirectedGroupAxis } from "../../directed/group/DirectedGroupAxis.js";
import { AbstractMergeGenerator } from "./AbstractMergeGenerator.js";
import type { GeneratorGroupingStrategy } from "../GeneratorGroupingStrategy.js";

/**
 * Options that are not in live containers wait until the containers are live
 * on the relevant merge plane before being added to the queue.
 *
 * @author robmoffat
 */
export abstract class AbstractWaitingContainerMergeGenerator extends AbstractMergeGenerator {
  private readonly waitingOptions: Map<Rectangular, Map<MergePlane, DirectedMergeOption[]>> =
    new Map();

  constructor(ms: DirectedMergeState, grouper: GeneratorGroupingStrategy,
    private readonly liveOnly: boolean,
  ) {
    super(ms, grouper);
  }

  override containerIsLive(c: Rectangular, mp: MergePlane): void {
    if (this.liveOnly) {
      const byPlane = this.waitingOptions.get(c);
      const waitList = byPlane?.get(mp);
      byPlane?.delete(mp);
      if (byPlane != null && byPlane.size === 0) {
        this.waitingOptions.delete(c);
      }
      if (waitList != null) {
        for (const mo of waitList) {
          this.grouper.addMergeOption(mo, this.getMyBestPriority(), this.ms);
        }
      }
    }
  }

  getCommonContainer(a: Group, b: Group): Rectangular {
    let ac: Set<Rectangular> = new Set(this.ms.containersFor(a));
    let bc: Set<Rectangular> = new Set(this.ms.containersFor(b));
    while (true) {
      if (ac.size === 0 || bc.size === 0) throw new LogicException("Group has no containers?");
      for (const container of ac) {
        if (bc.has(container)) return container;
      }

      ac = withParents(ac);
      bc = withParents(bc);
    }
  }

  override addMergeOption(
    g1: Group,
    g2: Group,
    alignedGroup: Group | null,
    alignedSide: Direction | null,
  ): void {
    if (this.liveOnly) {
      const c = this.getCommonContainer(g1, g2);
      const mp =
        DirectedGroupAxis.getMergePlane(g1, g2) ??
        DirectedGroupAxis.getState(g1) ??
        MergePlane.UNDIRECTED;
      if (this.ms.isContainerLive(c, mp)) {
        super.addMergeOption(g1, g2, alignedGroup, alignedSide);
      } else {
        let byPlane = this.waitingOptions.get(c);
        if (byPlane == null) {
          byPlane = new Map();
          this.waitingOptions.set(c, byPlane);
        }
        let waitList = byPlane.get(mp);
        if (waitList == null) {
          waitList = [];
          byPlane.set(mp, waitList);
        }
        const p = this.getMyBestPriority();
        const mo = createDirectedMergeOption(
          g1,
          g2,
          this.ms.nextMergeOptionNumber(),
          p,
          alignedGroup,
          alignedSide,
          this.ms,
        );
        waitList.push(mo);
      }
    } else {
      super.addMergeOption(g1, g2, alignedGroup, alignedSide);
    }
  }
}

function withParents(s: Set<Rectangular>): Set<Rectangular> {
  const out = new Set(s);
  for (const it of s) {
    const p = it.getContainer();
    if (p != null) out.add(p);
  }
  return out;
}
