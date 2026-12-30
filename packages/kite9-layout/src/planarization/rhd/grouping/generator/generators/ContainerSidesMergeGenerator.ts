import type { Rectangular } from "@kite9/model";
import { orientationFor } from "../../basic/group/container-orientation.js";
import type { Group } from "../../basic/group/Group.js";
import type { DirectedMergeState } from "../../directed/merge/DirectedMergeState.js";
import { MergePlane, mergePlaneMatches } from "../../directed/merge/MergePlane.js";
import { DirectedGroupAxis } from "../../directed/group/DirectedGroupAxis.js";
import { isAxisSidesPair } from "../../directed/rules/predicates.js";
import { AbstractMergeGenerator } from "./AbstractMergeGenerator.js";
import type { GeneratorGroupingStrategy } from "../GeneratorGroupingStrategy.js";
import { CONTAINER_AXIS_SIDE } from "../../directed/merge/priorities.js";

/**
 * Merge one construction-axis side to its content: left/right to body on
 * X-first, up/down to body on Y-first.
 * Floor {@link CONTAINER_AXIS_SIDE}.
 */
export class ContainerSidesMergeGenerator extends AbstractMergeGenerator {
  alreadyDone: Map<Rectangular, Map<MergePlane, Set<Group>>> = new Map();

  constructor(ms: DirectedMergeState, grouper: GeneratorGroupingStrategy) {
    super(ms, grouper);
  }

  override containerIsLive(c: Rectangular, mp: MergePlane): void {
    super.containerIsLive(c, mp);
    let byPlane = this.alreadyDone.get(c);
    if (byPlane == null) {
      byPlane = new Map();
      this.alreadyDone.set(c, byPlane);
    }
    byPlane.set(mp, new Set());
  }

  private alreadyDoneSet(c: Rectangular, mp: MergePlane): Set<Group> {
    let byPlane = this.alreadyDone.get(c);
    if (byPlane == null) {
      byPlane = new Map();
      this.alreadyDone.set(c, byPlane);
    }
    let set = byPlane.get(mp);
    if (set == null) {
      set = new Set();
      byPlane.set(mp, set);
    }
    return set;
  }

  private generateForContainer(c: Rectangular, mp: MergePlane): void {
    this.log.send(
      this.log.go()
        ? null
        : "Generating " + this.getCode() + " options for " + c + " in axis " + mp,
    );
    const myAlreadyDone = this.alreadyDoneSet(c, mp);
    const csi = this.ms.getStateFor(c, mp);
    if (csi == null) return;

    const ready: Group[] = [];
    for (const group of csi.contents) {
      if (!mergePlaneMatches(mp, DirectedGroupAxis.getState(group))) continue;
      myAlreadyDone.add(group);
      if (orientationFor(group, c) == null) continue;
      ready.push(group);
    }

    for (let i = 0; i < ready.length; i++) {
      for (let j = i + 1; j < ready.length; j++) {
        const ga = ready[i]!;
        const gb = ready[j]!;
        if (isAxisSidesPair(ga, gb, this.ms, mp) == null) continue;
        this.addMergeOption(ga, gb);
      }
    }
  }

  protected override getMyBestPriority(): number {
    return CONTAINER_AXIS_SIDE;
  }

  private isLiveForPlane(c: Rectangular, mp: MergePlane): boolean {
    return this.ms.isContainerLive(c, mp);
  }

  generate(poll: Group): void {
    for (const c of this.ms.containersFor(poll)) {
      const state = DirectedGroupAxis.getState(poll);
      switch (state) {
        case MergePlane.UNDIRECTED: {
          if (this.isLiveForPlane(c, MergePlane.UNDIRECTED)) {
            if (this.alreadyDone.get(c)?.get(MergePlane.UNDIRECTED)?.has(poll)) return;
            this.generateForContainer(c, MergePlane.UNDIRECTED);
          }
          if (this.isLiveForPlane(c, MergePlane.X_FIRST_MERGE)) {
            if (this.alreadyDone.get(c)?.get(MergePlane.X_FIRST_MERGE)?.has(poll)) return;
            this.generateForContainer(c, MergePlane.X_FIRST_MERGE);
          }
          if (this.isLiveForPlane(c, MergePlane.Y_FIRST_MERGE)) {
            if (this.alreadyDone.get(c)?.get(MergePlane.Y_FIRST_MERGE)?.has(poll)) return;
            this.generateForContainer(c, MergePlane.Y_FIRST_MERGE);
          }
          break;
        }
        case MergePlane.X_FIRST_MERGE:
          if (this.ms.isContainerLive(c, MergePlane.X_FIRST_MERGE)) {
            if (this.alreadyDone.get(c)?.get(MergePlane.X_FIRST_MERGE)?.has(poll)) return;
            this.generateForContainer(c, MergePlane.X_FIRST_MERGE);
          }
          break;
        case MergePlane.Y_FIRST_MERGE:
          if (this.ms.isContainerLive(c, MergePlane.Y_FIRST_MERGE)) {
            if (this.alreadyDone.get(c)?.get(MergePlane.Y_FIRST_MERGE)?.has(poll)) return;
            this.generateForContainer(c, MergePlane.Y_FIRST_MERGE);
          }
          break;
      }
    }
  }

  override getCode(): string {
    return "ContainerAxisSides";
  }
}
