import { Direction, type Rectangular } from "@kite9/model";
import {
  isConnected,
  isRectangular,
} from "../../../../../common/elements/TypeGuards.js";
import { LogicException } from "../../../../../logging/LogicException.js";
import type { ContradictionHandler } from "../../../links/ContradictionHandler.js";
import type { LinkDetail } from "../../../links/LinkManager.js";
import {
  containersOf,
  isCompassDirection,
  orientationFor,
  replaceOrientation,
  stripContainer,
} from "../../basic/group/container-orientation.js";
import type { ContainerOrientation, Group } from "../../basic/group/Group.js";
import type { LeafGroup } from "../../basic/group/LeafGroup.js";
import { BasicMergeState } from "../../basic/merge/BasicMergeState.js";
import { DirectedGroupAxis } from "../group/DirectedGroupAxis.js";
import { MergePlane } from "./MergePlane.js";

/** Per-plane contents / completeness / role buckets for one container. */
export class ContainerStateInfo {
  readonly contents: Set<Group> = new Set();
  readonly incompleteSubcontainers: Set<Rectangular> = new Set<Rectangular>();
  done = false;

  /** Compass-side groups currently in {@link contents}. */
  readonly sideBuckets: Map<Direction, Set<Group>> = new Map([
    [Direction.UP, new Set()],
    [Direction.DOWN, new Set()],
    [Direction.LEFT, new Set()],
    [Direction.RIGHT, new Set()],
  ]);
  /** Ordered `"body"` contents. */
  readonly bodyBucket: Set<Group> = new Set();
  /** Undirected / `direction: null` contents. */
  readonly nullBucket: Set<Group> = new Set();
  /** Mixed-role contents. */
  readonly mixedBucket: Set<Group> = new Set();
}

/** Container is either undirected-only or X+Y — never mixed. */
export type ContainerMode = "UNDIRECTED" | "XY";

export type ContainerPlanes =
  | { mode: "UNDIRECTED"; undirected: ContainerStateInfo }
  | { mode: "XY"; x: ContainerStateInfo; y: ContainerStateInfo };

/**
 * {@link BasicMergeState} plus mode-discriminated container bookkeeping and
 * side-peer indexes for {@link isAxisCombineReady}.
 */
export class DirectedMergeState extends BasicMergeState {
  protected readonly containerStates: Map<Rectangular, ContainerPlanes> = new Map();

  /** Live containers per merge plane. */
  private readonly liveContainers: Map<MergePlane, Set<Rectangular>> = new Map([
    [MergePlane.X_FIRST_MERGE, new Set()],
    [MergePlane.Y_FIRST_MERGE, new Set()],
    [MergePlane.UNDIRECTED, new Set()],
  ]);

  /** Leaf ordinals with a compass-side orientation on each container. */
  readonly sideLeafOrdinalsByContainer: Map<Rectangular, Set<number>> = new Map();

  /** Side containers touched by each leaf ordinal (reverse of above). */
  readonly sideContainersByOrdinal: Map<number, Set<Rectangular>> = new Map();

  constructor(ch: ContradictionHandler, elements: number) {
    super(ch, elements);
  }

  getContainerMode(c: Rectangular): ContainerMode {
    return this.ensureContainer(c).mode;
  }

  getContainerPlanes(c: Rectangular): ContainerPlanes {
    return this.ensureContainer(c);
  }

  /**
   * Active CSI for `mp` in the container's current mode.
   * Returns null if `mp` is inactive for that mode (do not auto-create the wrong plane).
   */
  getStateFor(c: Rectangular, mp: MergePlane): ContainerStateInfo | null {
    const planes = this.ensureContainer(c);
    if (planes.mode === "UNDIRECTED") {
      return mp === MergePlane.UNDIRECTED ? planes.undirected : null;
    }
    if (mp === MergePlane.X_FIRST_MERGE) return planes.x;
    if (mp === MergePlane.Y_FIRST_MERGE) return planes.y;
    return null;
  }

  /** Create container in UNDIRECTED mode if missing. */
  ensureContainer(c: Rectangular): ContainerPlanes {
    let planes = this.containerStates.get(c);
    if (planes == null) {
      const undirected = new ContainerStateInfo();
      this.seedIncompleteSubcontainers(c, MergePlane.UNDIRECTED, undirected);
      planes = { mode: "UNDIRECTED", undirected };
      this.containerStates.set(c, planes);
    }
    return planes;
  }

  /** Init: ensure container exists in UNDIRECTED mode only. */
  ensureAllPlanes(c: Rectangular): void {
    this.ensureContainer(c);
  }

  getContainers(): Rectangular[] {
    return [...this.containerStates.keys()];
  }

  /**
   * Rebuild the mode discriminant. Returns planes that should get
   * {@link startContainerMerge} from the lifecycle host.
   */
  switchContainerModeData(c: Rectangular, target: ContainerMode): MergePlane[] {
    const planes = this.ensureContainer(c);
    if (planes.mode === target) return [];

    if (target === "XY") {
      if (planes.mode !== "UNDIRECTED") {
        throw new LogicException("switchContainerMode: expected UNDIRECTED");
      }
      const groups = [...planes.undirected.contents];
      const x = new ContainerStateInfo();
      const y = new ContainerStateInfo();
      this.seedIncompleteSubcontainers(c, MergePlane.X_FIRST_MERGE, x);
      this.seedIncompleteSubcontainers(c, MergePlane.Y_FIRST_MERGE, y);
      for (const g of groups) {
        x.contents.add(g);
        y.contents.add(g);
      }
      this.refreshRoleBuckets(c, x);
      this.refreshRoleBuckets(c, y);
      this.containerStates.set(c, { mode: "XY", x, y });
      this.removeLiveContainer(c, MergePlane.UNDIRECTED);
      this.log.send(
        this.log.go() ? null : `switchContainerMode ${c} UNDIRECTED→XY groups=${groups.length}`,
      );
      return [MergePlane.X_FIRST_MERGE, MergePlane.Y_FIRST_MERGE];
    }

    // XY → UNDIRECTED
    if (planes.mode !== "XY") {
      throw new LogicException("switchContainerMode: expected XY");
    }
    const unique = new Set<Group>([...planes.x.contents, ...planes.y.contents]);
    const undirected = new ContainerStateInfo();
    this.seedIncompleteSubcontainers(c, MergePlane.UNDIRECTED, undirected);
    for (const g of unique) {
      undirected.contents.add(g);
    }
    this.refreshRoleBuckets(c, undirected);
    this.containerStates.set(c, { mode: "UNDIRECTED", undirected });
    this.removeLiveContainer(c, MergePlane.X_FIRST_MERGE);
    this.removeLiveContainer(c, MergePlane.Y_FIRST_MERGE);
    this.log.send(
      this.log.go() ? null : `switchContainerMode ${c} XY→UNDIRECTED groups=${unique.size}`,
    );
    return [MergePlane.UNDIRECTED];
  }

  override removeLiveGroup(a: Group): void {
    super.removeLiveGroup(a);
    const state = DirectedGroupAxis.getState(a);
    for (const c of containersOf(a)) {
      const planes = this.containerStates.get(c);
      if (planes == null) continue;
      if (planes.mode === "XY") {
        if (state === MergePlane.UNDIRECTED) {
          planes.x.contents.delete(a);
          planes.y.contents.delete(a);
          this.refreshRoleBuckets(c, planes.x);
          this.refreshRoleBuckets(c, planes.y);
        } else if (state === MergePlane.X_FIRST_MERGE) {
          planes.x.contents.delete(a);
          this.refreshRoleBuckets(c, planes.x);
        } else {
          planes.y.contents.delete(a);
          this.refreshRoleBuckets(c, planes.y);
        }
      } else {
        planes.undirected.contents.delete(a);
        this.refreshRoleBuckets(c, planes.undirected);
      }
    }
  }

  removeLiveContainer(c: Rectangular, mp: MergePlane): void {
    this.liveContainers.get(mp)?.delete(c);
  }

  /**
   * Register group in container CSI for its current merge plane;
   * ensure an orientation entry exists.
   * Caller must {@link switchContainerModeData} first if mode does not match `mp`.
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
    this.addGroupToContainerPlane(toAdd, c2, mp);
    this.refreshBucketsForGroup(toAdd, c2);
  }

  /**
   * Explicit-plane CSI membership. In XY mode, undirected-state groups may be
   * listed on X and/or Y (dual-list after switch / axis-commit).
   */
  addGroupToContainerPlane(g: Group, c: Rectangular, mp: MergePlane): void {
    const mode = this.getContainerMode(c);
    if (mode === "UNDIRECTED" && mp !== MergePlane.UNDIRECTED) {
      throw new LogicException(
        `Cannot add to ${mp} while container is UNDIRECTED — switchContainerMode first`,
      );
    }
    if (mode === "XY" && mp === MergePlane.UNDIRECTED) {
      throw new LogicException(
        "Cannot add to UNDIRECTED while container is XY — switchContainerMode first",
      );
    }
    const csi = this.getStateFor(c, mp);
    if (csi == null) {
      throw new LogicException(`No CSI for container plane ${mp} (mode=${mode})`);
    }
    if (csi.done) {
      this.reopenContainerPlane(c, mp);
    }
    csi.contents.add(g);
    this.refreshRoleBuckets(c, csi);
  }

  removeGroupFromContainerPlane(g: Group, c: Rectangular, mp: MergePlane): void {
    const csi = this.getStateFor(c, mp);
    if (csi == null) return;
    csi.contents.delete(g);
    this.refreshRoleBuckets(c, csi);
  }

  /**
   * Move a group from one plane CSI to another on the same container (axis commit).
   * In XY mode, `from === UNDIRECTED` means dual-listed: remove from the opposite of `to`
   * is handled by callers; this deletes `from` if active and adds to `to`.
   */
  moveGroupPlane(g: Group, c: Rectangular, from: MergePlane, to: MergePlane): void {
    if (from === to) return;
    const mode = this.getContainerMode(c);
    if (mode === "XY" && from === MergePlane.UNDIRECTED) {
      // Dual-listed: drop from the compound's plane (opposite of kept `to`)
      if (to === MergePlane.Y_FIRST_MERGE) {
        this.removeGroupFromContainerPlane(g, c, MergePlane.X_FIRST_MERGE);
      } else if (to === MergePlane.X_FIRST_MERGE) {
        this.removeGroupFromContainerPlane(g, c, MergePlane.Y_FIRST_MERGE);
      }
      const csi = this.getStateFor(c, to);
      if (csi == null) {
        throw new LogicException(`moveGroupPlane: no CSI for ${to}`);
      }
      if (csi.done) this.reopenContainerPlane(c, to);
      csi.contents.add(g);
      this.refreshRoleBuckets(c, csi);
      return;
    }
    const fromCsi = this.getStateFor(c, from);
    if (fromCsi != null) {
      fromCsi.contents.delete(g);
      this.refreshRoleBuckets(c, fromCsi);
    }
    const csi = this.getStateFor(c, to);
    if (csi == null) {
      throw new LogicException(`moveGroupPlane: no CSI for ${to} (mode=${mode})`);
    }
    if (csi.done) {
      this.reopenContainerPlane(c, to);
    }
    csi.contents.add(g);
    this.refreshRoleBuckets(c, csi);
  }

  /** Re-open a completed plane so new groups can merge on it. */
  reopenContainerPlane(c: Rectangular, mp: MergePlane): void {
    const csi = this.getStateFor(c, mp);
    if (csi == null || !csi.done) return;
    csi.done = false;
    this.removeLiveContainer(c, mp);
    const parent = c.getContainer();
    if (parent != null) {
      // Parent must be on a mode that has this plane
      if (this.getContainerMode(parent) === "UNDIRECTED" && mp !== MergePlane.UNDIRECTED) {
        // Parent still undirected — mark incomplete on undirected until parent switches
        const pcs = this.getStateFor(parent, MergePlane.UNDIRECTED);
        pcs?.incompleteSubcontainers.add(c);
        if (pcs?.done) {
          this.reopenContainerPlane(parent, MergePlane.UNDIRECTED);
        }
      } else {
        const pcs = this.getStateFor(parent, mp);
        if (pcs != null) {
          pcs.incompleteSubcontainers.add(c);
          if (pcs.done) {
            this.reopenContainerPlane(parent, mp);
          }
        }
      }
    }
  }

  removeGroupFromContainer(g: Group, c: Rectangular): void {
    const within = orientationFor(g, c);
    if (within == null) {
      throw new LogicException("Group not present in an existing container" + g);
    }
    stripContainer(g, c);
    const state = DirectedGroupAxis.getState(g);
    const planes = this.containerStates.get(c);
    if (planes == null) return;
    if (planes.mode === "XY") {
      if (state === MergePlane.UNDIRECTED) {
        planes.x.contents.delete(g);
        planes.y.contents.delete(g);
        this.refreshRoleBuckets(c, planes.x);
        this.refreshRoleBuckets(c, planes.y);
      } else if (state === MergePlane.X_FIRST_MERGE) {
        planes.x.contents.delete(g);
        this.refreshRoleBuckets(c, planes.x);
      } else {
        planes.y.contents.delete(g);
        this.refreshRoleBuckets(c, planes.y);
      }
    } else {
      planes.undirected.contents.delete(g);
      this.refreshRoleBuckets(c, planes.undirected);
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
    const planes = this.containerStates.get(container);
    if (planes == null) return true;
    if (planes.mode === "UNDIRECTED") {
      if (mp !== MergePlane.UNDIRECTED) return true; // not open yet → treat incomplete for directed filters
      return !planes.undirected.done;
    }
    // XY mode
    if (mp === MergePlane.UNDIRECTED) return false; // undirected plane inactive / done
    const csi = this.getStateFor(container, mp);
    return csi == null || !csi.done;
  }

  /**
   * Build side-peer indexes for {@link isAxisCombineReady}.
   * Call once after all leaves and orientations are wired.
   */
  indexSidePeers(leaves: Iterable<LeafGroup>): void {
    this.sideLeafOrdinalsByContainer.clear();
    this.sideContainersByOrdinal.clear();
    for (const leaf of leaves) {
      const ordinal = leaf.groupNumber;
      for (const o of leaf.containerOrientations) {
        if (!isCompassDirection(o.direction)) continue;
        let peers = this.sideLeafOrdinalsByContainer.get(o.container);
        if (peers == null) {
          peers = new Set();
          this.sideLeafOrdinalsByContainer.set(o.container, peers);
        }
        peers.add(ordinal);
        let containers = this.sideContainersByOrdinal.get(ordinal);
        if (containers == null) {
          containers = new Set();
          this.sideContainersByOrdinal.set(ordinal, containers);
        }
        containers.add(o.container);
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

  /**
   * Every container that is live on `mp` and present in both groups'
   * orientations and CSI membership. Stage-2 scorers and generators use this.
   */
  getCommonLiveContainers(a: Group, b: Group, mp: MergePlane): Rectangular[] {
    const out: Rectangular[] = [];
    const bSet = new Set(this.containersFor(b));
    for (const container of this.containersFor(a)) {
      if (!bSet.has(container)) continue;
      if (!this.isContainerLive(container, mp)) continue;
      const csi = this.getStateFor(container, mp);
      if (csi == null) continue;
      if (!csi.contents.has(a) || !csi.contents.has(b)) continue;
      out.push(container);
    }
    return out;
  }

  /** Rebuild CSI role buckets from current contents + orientations. */
  refreshRoleBuckets(c: Rectangular, csi: ContainerStateInfo): void {
    for (const bucket of csi.sideBuckets.values()) bucket.clear();
    csi.bodyBucket.clear();
    csi.nullBucket.clear();
    csi.mixedBucket.clear();
    for (const g of csi.contents) {
      const o = orientationFor(g, c);
      const d = o?.direction ?? null;
      if (isCompassDirection(d)) {
        csi.sideBuckets.get(d)!.add(g);
      } else if (d === "body") {
        csi.bodyBucket.add(g);
      } else if (d === "mixed") {
        csi.mixedBucket.add(g);
      } else {
        csi.nullBucket.add(g);
      }
    }
  }

  private refreshBucketsForGroup(g: Group, c: Rectangular): void {
    const planes = this.containerStates.get(c);
    if (planes == null) return;
    if (planes.mode === "UNDIRECTED") {
      if (planes.undirected.contents.has(g)) {
        this.refreshRoleBuckets(c, planes.undirected);
      }
      return;
    }
    if (planes.x.contents.has(g)) this.refreshRoleBuckets(c, planes.x);
    if (planes.y.contents.has(g)) this.refreshRoleBuckets(c, planes.y);
  }

  private seedIncompleteSubcontainers(
    c: Rectangular,
    mp: MergePlane,
    csi: ContainerStateInfo,
  ): void {
    for (const child of c.getContents()) {
      if (isRectangular(child) && isConnected(child)) {
        const childPlanes = this.containerStates.get(child);
        if (childPlanes == null) {
          csi.incompleteSubcontainers.add(child);
          continue;
        }
        if (mp === MergePlane.UNDIRECTED) {
          if (childPlanes.mode === "UNDIRECTED" && !childPlanes.undirected.done) {
            csi.incompleteSubcontainers.add(child);
          } else if (childPlanes.mode === "XY") {
            // Child still has directed work — parent undirected waits
            if (!childPlanes.x.done || !childPlanes.y.done) {
              csi.incompleteSubcontainers.add(child);
            }
          }
        } else if (childPlanes.mode === "XY") {
          const childCsi =
            mp === MergePlane.X_FIRST_MERGE ? childPlanes.x : childPlanes.y;
          if (!childCsi.done) csi.incompleteSubcontainers.add(child);
        } else if (!childPlanes.undirected.done) {
          csi.incompleteSubcontainers.add(child);
        }
      }
    }
  }

}
