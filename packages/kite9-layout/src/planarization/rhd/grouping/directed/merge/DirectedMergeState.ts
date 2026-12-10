import type { Rectangular } from "@kite9/model";
import {
  isConnected,
  isRectangular,
} from "../../../../../common/elements/TypeGuards.js";
import { LogicException } from "../../../../../logging/LogicException.js";
import type { ContradictionHandler } from "../../../links/ContradictionHandler.js";
import type { LinkDetail } from "../../../links/LinkManager.js";
import {
  containersOf,
  orientationFor,
  replaceOrientation,
  stripContainer,
} from "../../basic/group/container-orientation.js";
import type { ContainerOrientation, Group } from "../../basic/group/Group.js";
import { leafContainer, type LeafGroup } from "../../basic/group/LeafGroup.js";
import { BasicMergeState } from "../../basic/merge/BasicMergeState.js";
import {
  directedLeavesCoveredByCompound,
  directedLeaversMask,
} from "../helpers/directedLeafCoverage.js";
import { DirectedGroupAxis } from "../group/DirectedGroupAxis.js";
import { ContainerMergeType } from "./ContainerMergeType.js";
import { ALL_MERGE_PLANES, MergePlane } from "./MergePlane.js";

/** Per-plane contents / completeness for one container. */
export class ContainerStateInfo {
  readonly contents: Set<Group> = new Set();
  readonly incompleteSubcontainers: Set<Rectangular> = new Set<Rectangular>();
  done = false;

  constructor(
    c: Rectangular,
    mp: MergePlane,
    containerStates: Map<Rectangular, Map<MergePlane, ContainerStateInfo>>,
  ) {
    let byPlane = containerStates.get(c);
    if (byPlane == null) {
      byPlane = new Map();
      containerStates.set(c, byPlane);
    }
    byPlane.set(mp, this);
  }
}

/**
 * Kotlin `ShapeIndex`: equal if the same group, or if the groups contain the same leaves; hashed
 * by the group's hash code. Represented as a string key combining both.
 */
function shapeIndex(g: Group): string {
  return `${g.hashCode()}|${g.leafList}`;
}

/**
 * {@link BasicMergeState} plus per-{@link MergePlane} container bookkeeping and
 * axis-combine / C⊆A indexes.
 */
export class DirectedMergeState extends BasicMergeState {
  protected readonly containerStates: Map<Rectangular, Map<MergePlane, ContainerStateInfo>> =
    new Map();

  /** Live containers per merge plane. */
  private readonly liveContainers: Map<MergePlane, Set<Rectangular>> = new Map([
    [MergePlane.X_FIRST_MERGE, new Set()],
    [MergePlane.Y_FIRST_MERGE, new Set()],
    [MergePlane.UNDIRECTED, new Set()],
  ]);

  /** live groups based on a key of which leaf groups they contain */
  private readonly noDirectedMergeNeeded: Map<string, Group> = new Map();

  /** Immediate container of each leaf (by leaf group number). */
  private readonly leafContainerByOrdinal: Map<number, Rectangular> = new Map();

  /** Leaf ordinals that start with directed edges, keyed by immediate container. */
  private readonly directedLeafOrdinalsByContainer: Map<Rectangular, Set<number>> = new Map();

  /** Leaf lookup for live / leaver checks during C ⊆ A. */
  private readonly leafByOrdinal: Map<number, LeafGroup> = new Map();

  constructor(ch: ContradictionHandler, elements: number) {
    super(ch, elements);
  }

  getStateFor(c: Rectangular, mp: MergePlane): ContainerStateInfo | null {
    let csi = this.containerStates.get(c)?.get(mp) ?? null;
    if (csi == null) {
      csi = new ContainerStateInfo(c, mp, this.containerStates);
      for (const child of c.getContents()) {
        if (isRectangular(child) && isConnected(child)) {
          const csi2 = this.getStateFor(child, mp);
          if (csi2 != null && !csi2.done) {
            csi.incompleteSubcontainers.add(child);
          }
        }
      }
    }
    return csi;
  }

  getContainers(): Rectangular[] {
    return [...this.containerStates.keys()];
  }

  override removeLiveGroup(a: Group): void {
    super.removeLiveGroup(a);
    const mp = DirectedGroupAxis.getState(a);
    for (const c of containersOf(a)) {
      this.containerStates.get(c)?.get(mp)?.contents.delete(a);
    }
    const i = shapeIndex(a);
    if (this.noDirectedMergeNeeded.get(i) === a) {
      this.noDirectedMergeNeeded.delete(i);
    }
  }

  removeLiveContainer(c: Rectangular, mp: MergePlane): void {
    this.liveContainers.get(mp)?.delete(c);
  }

  /**
   * Register group in container reverse index for its current merge plane;
   * ensure an orientation entry exists.
   */
  addGroupToContainer(toAdd: Group, c2: Rectangular, orientation?: ContainerOrientation): void {
    const mp = DirectedGroupAxis.getState(toAdd);
    this.log.send(
      "Mapping " + toAdd.groupNumber + " into container " + c2 + " plane " + mp,
    );
    if (orientation != null) {
      replaceOrientation(toAdd, orientation);
    } else if (orientationFor(toAdd, c2) == null) {
      replaceOrientation(toAdd, {
        container: c2,
        direction: null,
        order: null,
        total: 1,
        count: 1,
      });
    }
    const csi = this.getStateFor(c2, mp)!;
    if (csi.done) {
      this.reopenContainerPlane(c2, mp);
    }
    csi.contents.add(toAdd);
  }

  /**
   * Move a group from one plane CSI to another on the same container (axis commit).
   */
  moveGroupPlane(g: Group, c: Rectangular, from: MergePlane, to: MergePlane): void {
    if (from === to) return;
    this.getStateFor(c, from)?.contents.delete(g);
    const csi = this.getStateFor(c, to)!;
    if (csi.done) {
      this.reopenContainerPlane(c, to);
    }
    csi.contents.add(g);
  }

  /** Re-open a completed plane so new groups can merge on it. */
  reopenContainerPlane(c: Rectangular, mp: MergePlane): void {
    const csi = this.getStateFor(c, mp);
    if (csi == null || !csi.done) return;
    csi.done = false;
    this.removeLiveContainer(c, mp);
    const parent = c.getContainer();
    if (parent != null) {
      const pcs = this.getStateFor(parent, mp)!;
      pcs.incompleteSubcontainers.add(c);
      if (pcs.done) {
        this.reopenContainerPlane(parent, mp);
      }
    }
  }

  removeGroupFromContainer(g: Group, c: Rectangular): void {
    const within = orientationFor(g, c);
    if (within == null) {
      throw new LogicException("Group not present in an existing container" + g);
    }
    stripContainer(g, c);
    const mp = DirectedGroupAxis.getState(g);
    this.containerStates.get(c)?.get(mp)?.contents.delete(g);
  }

  /** Ensure CSI exists for every plane on `c` (used at init). */
  ensureAllPlanes(c: Rectangular): void {
    for (const mp of ALL_MERGE_PLANES) {
      this.getStateFor(c, mp);
    }
  }

  addLiveContainer(c: Rectangular, mp: MergePlane): void {
    this.log.send(`Making container live:${c} plane:${mp}`);
    this.liveContainers.get(mp)!.add(c);
  }

  isContainerLive(container: Rectangular, mp: MergePlane): boolean {
    return this.liveContainers.get(mp)?.has(container) ?? false;
  }

  /** True while the container plane is still incomplete (not done). */
  isContainerIncomplete(container: Rectangular, mp: MergePlane): boolean {
    const csi = this.containerStates.get(container)?.get(mp);
    return csi == null || !csi.done;
  }

  /**
   * Build indexes for X∪Y closure checks. Call once after all leaves and
   * directed links are wired.
   */
  indexDirectedLeaves(leaves: Iterable<LeafGroup>): void {
    this.leafContainerByOrdinal.clear();
    this.directedLeafOrdinalsByContainer.clear();
    this.leafByOrdinal.clear();
    const mask = directedLeaversMask();
    for (const leaf of leaves) {
      const c = leafContainer(leaf);
      this.leafContainerByOrdinal.set(leaf.groupNumber, c);
      this.leafByOrdinal.set(leaf.groupNumber, leaf);
      if (leaf.linkManager.subset(mask).length > 0) {
        let set = this.directedLeafOrdinalsByContainer.get(c);
        if (set == null) {
          set = new Set();
          this.directedLeafOrdinalsByContainer.set(c, set);
        }
        set.add(leaf.groupNumber);
      }
    }
  }

  protected override isLinkCounted(
    from: Group | null,
    to: Group | null,
    via: Group,
    ld: LinkDetail | null,
  ): boolean {
    if (DirectedGroupAxis.compatibleNeighbour(from!, via)) {
      return super.isLinkCounted(from, to, via, ld);
    } else {
      return false;
    }
  }

  getContainerMergeType(a: Group, b: Group): ContainerMergeType {
    const mp = DirectedGroupAxis.getMergePlane(a, b) ?? DirectedGroupAxis.getState(a);
    const common = this.hasCommonLiveContainer(a, b, mp);
    const increases = this.increasesContainers(a, b);
    if (common) {
      return increases
        ? ContainerMergeType.JOINING_EXTRA_CONTAINERS
        : ContainerMergeType.WITHIN_LIVE_CONTAINER;
    } else {
      return ContainerMergeType.NO_LIVE_CONTAINER;
    }
  }

  private hasCommonLiveContainer(
    a: Group,
    b: Group,
    mp: NonNullable<ReturnType<typeof DirectedGroupAxis.getMergePlane>>,
  ): boolean {
    const bcSet = new Set(this.containersFor(b));
    for (const container of this.containersFor(a)) {
      if (
        bcSet.has(container) &&
        (this.isContainerLive(container, mp) ||
          (mp !== MergePlane.UNDIRECTED &&
            this.isContainerLive(container, MergePlane.UNDIRECTED)))
      ) {
        return true;
      }
    }
    return false;
  }

  /**
   * If the resulting group is going to end up with more live containers than a or b individually,
   * return true.
   */
  increasesContainers(a: Group | null, b: Group | null): boolean {
    const ac = this.containersFor(a);
    const bc = this.containersFor(b);
    return hasDifferentContainers(ac, bc) && hasDifferentContainers(bc, ac);
  }

  /**
   * True when directed work for this group is exhausted enough for X∪Y NON-LAYOUT combine
   * (AxisCombineMergeGenerator / AXIS_COMBINE = 75):
   * - the group itself has no unincluded directed leavers, and
   * - every directed leaf in the immediate containers of this group's leaves
   *   (plus nested containers under those) is already in this group's leaf set.
   */
  completedDirectionalMerge(combined: Group): boolean {
    if (this.hasUnincludedDirectedLinks(combined)) return false;
    return directedLeavesCoveredByCompound(
      combined,
      this.leafContainerByOrdinal,
      this.directedLeafOrdinalsByContainer,
      this.leafByOrdinal,
    );
  }

  private hasUnincludedDirectedLinks(g: Group): boolean {
    return g.linkManager.subset(directedLeaversMask()).length > 0;
  }

  /**
   * Other-plane live compound with the same leaves, when both sides have finished
   * directed work (for X∪Y combine).
   */
  findAxisCombinePartner(a: Group): Group | null {
    if (!this.completedDirectionalMerge(a)) return null;
    const key = shapeIndex(a);
    const aPlane = DirectedGroupAxis.getState(a);
    for (const g of this.groups()) {
      if (g === a) continue;
      if (shapeIndex(g) !== key) continue;
      if (DirectedGroupAxis.getState(g) === aPlane) continue;
      if (!this.completedDirectionalMerge(g)) continue;
      return g;
    }
    return null;
  }

  getCompoundGroupWithSameContents(g: Group): Group | null {
    return this.findAxisCombinePartner(g) ?? this.noDirectedMergeNeeded.get(shapeIndex(g)) ?? null;
  }

  override addLiveGroup(group: Group): void {
    super.addLiveGroup(group);
    if (this.completedDirectionalMerge(group)) {
      const i = shapeIndex(group);
      const existing = this.noDirectedMergeNeeded.get(i);
      if (existing == null) {
        this.noDirectedMergeNeeded.set(i, group);
      }
    }
  }
}

function hasDifferentContainers(ac: readonly Rectangular[], bc: readonly Rectangular[]): boolean {
  const bcSet = new Set(bc);
  for (const container of ac) {
    if (!bcSet.has(container)) {
      return true;
    }
  }
  return false;
}
