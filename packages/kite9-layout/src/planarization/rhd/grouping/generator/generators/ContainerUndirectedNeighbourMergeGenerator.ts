import type { Rectangular } from "@kite9/model";
import type { Group } from "../../basic/group/Group.js";
import type { DirectedMergeState } from "../../directed/merge/DirectedMergeState.js";
import { MergePlane, mergePlaneMatches } from "../../directed/merge/MergePlane.js";
import { DirectedGroupAxis } from "../../directed/group/DirectedGroupAxis.js";
import { AbstractMergeGenerator } from "./AbstractMergeGenerator.js";
import type { GeneratorGroupingStrategy } from "../GeneratorGroupingStrategy.js";
import { CONTAINER_NEIGHBOUR } from "../../directed/merge/priorities.js";

/**
 * Ordinal-adjacent merges inside a live container — no link required. When a group is
 * polled, generates consecutive pairwise options among plane-matching live contents
 * (sorted by `groupOrdinal`). For {@link MergePlane.UNDIRECTED}, runs both X-first and
 * Y-first passes. Done once per container plane via `dontDo`.
 *
 * @author robmoffat
 */
export class ContainerUndirectedNeighbourMergeGenerator extends AbstractMergeGenerator {
  dontDo: Map<Rectangular, Map<MergePlane, Set<Group>>> = new Map();

  constructor(ms: DirectedMergeState, grouper: GeneratorGroupingStrategy) {
    super(ms, grouper);
  }

  override containerIsLive(c: Rectangular, mp: MergePlane): void {
    super.containerIsLive(c, mp);
    let byPlane = this.dontDo.get(c);
    if (byPlane == null) {
      byPlane = new Map();
      this.dontDo.set(c, byPlane);
    }
    byPlane.set(mp, new Set());
  }

  private dontDoSet(c: Rectangular, mp: MergePlane): Set<Group> {
    let byPlane = this.dontDo.get(c);
    if (byPlane == null) {
      byPlane = new Map();
      this.dontDo.set(c, byPlane);
    }
    let set = byPlane.get(mp);
    if (set == null) {
      set = new Set();
      byPlane.set(mp, set);
    }
    return set;
  }

  private planeContents(c: Rectangular, mp: MergePlane): Iterable<Group> {
    const primary = this.ms.getStateFor(c, mp)?.contents ?? new Set<Group>();
    if (mp === MergePlane.UNDIRECTED) return primary;
    const undirected =
      this.ms.getStateFor(c, MergePlane.UNDIRECTED)?.contents ?? new Set<Group>();
    if (undirected.size === 0) return primary;
    const out = new Set(primary);
    for (const g of undirected) out.add(g);
    return out;
  }

  private generateNeighboursForContainer(c: Rectangular, mp: MergePlane): void {
    this.log.send(
      this.log.go()
        ? null
        : "Generating " + this.getCode() + " options for " + c + " in axis " + mp,
    );
    const myDontDo = this.dontDoSet(c, mp);
    const orderedItems: Group[] = [];
    for (const group of this.planeContents(c, mp)) {
      if (mergePlaneMatches(mp, DirectedGroupAxis.getState(group))) {
        myDontDo.add(group);
        orderedItems.push(group);
      }
    }
    orderedItems.sort((o1, o2) => o1.groupOrdinal - o2.groupOrdinal);
    this.createNeighbourMergeOptions(orderedItems);
  }

  private createNeighbourMergeOptions(orderedItems: Group[]): void {
    let prev: Group | null = null;
    for (const current of orderedItems) {
      if (prev != null) {
        this.addMergeOption(prev, current, null, null);
      }
      prev = current;
    }
  }

  protected override getMyBestPriority(): number {
    return CONTAINER_NEIGHBOUR;
  }

  private isLiveForPlane(c: Rectangular, mp: MergePlane): boolean {
    return (
      this.ms.isContainerLive(c, mp) ||
      (mp !== MergePlane.UNDIRECTED && this.ms.isContainerLive(c, MergePlane.UNDIRECTED))
    );
  }

  generate(poll: Group): void {
    for (const c of this.ms.containersFor(poll)) {
      const state = DirectedGroupAxis.getState(poll);
      switch (state) {
        case MergePlane.UNDIRECTED: {
          if (this.isLiveForPlane(c, MergePlane.X_FIRST_MERGE)) {
            if (this.dontDo.get(c)?.get(MergePlane.X_FIRST_MERGE)?.has(poll)) return;
            this.generateNeighboursForContainer(c, MergePlane.X_FIRST_MERGE);
          }
          if (this.isLiveForPlane(c, MergePlane.Y_FIRST_MERGE)) {
            if (this.dontDo.get(c)?.get(MergePlane.Y_FIRST_MERGE)?.has(poll)) return;
            this.generateNeighboursForContainer(c, MergePlane.Y_FIRST_MERGE);
          }
          break;
        }
        case MergePlane.X_FIRST_MERGE:
          if (this.ms.isContainerLive(c, MergePlane.X_FIRST_MERGE)) {
            if (this.dontDo.get(c)?.get(MergePlane.X_FIRST_MERGE)?.has(poll)) return;
            this.generateNeighboursForContainer(c, MergePlane.X_FIRST_MERGE);
          }
          break;
        case MergePlane.Y_FIRST_MERGE:
          if (this.ms.isContainerLive(c, MergePlane.Y_FIRST_MERGE)) {
            if (this.dontDo.get(c)?.get(MergePlane.Y_FIRST_MERGE)?.has(poll)) return;
            this.generateNeighboursForContainer(c, MergePlane.Y_FIRST_MERGE);
          }
          break;
      }
    }
  }

  override getCode(): string {
    return "ContainerNeighbour";
  }
}
