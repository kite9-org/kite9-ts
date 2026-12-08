import type { Rectangular } from "@kite9/model";
import { PriorityQueue } from "../../../../../common/algorithms/ssp/PriorityQueue.js";
import { isConnected, isRectangular } from "../../../../../common/elements/TypeGuards.js";
import { kite9Log, type Kite9Log } from "../../../../../logging/Kite9Log.js";
import type { Logable } from "../../../../../logging/Logable.js";
import { LogicException } from "../../../../../logging/LogicException.js";
import type { ContradictionHandler } from "../../../links/ContradictionHandler.js";
import type { LinkDetail } from "../../../links/LinkManager.js";
import { ContainerStateInfo, GroupResult } from "../../GroupResult.js";
import { containersOf, orientationFor, replaceOrientation, stripContainer } from "../group/container-orientation.js";
import type { ContainerOrientation, Group } from "../group/Group.js";
import type { MergeKey } from "./MergeKey.js";
import type { MergeOption } from "./MergeOption.js";

export class BasicMergeState extends GroupResult implements Logable {
  readonly log: Kite9Log = kite9Log(this);

  protected readonly liveGroups: Set<Group> = new Set<Group>();

  /** options in processing order */
  protected readonly optionQueue: PriorityQueue<MergeOption>;

  /** contains all considered merge options, legal ones outrank illegal ones */
  protected readonly bestOptions: Map<string, MergeOption> = new Map();

  private readonly liveContainers: Set<Rectangular> = new Set<Rectangular>();
  private nextMergeNumber = 0;

  constructor(
    public contradictionHandler: ContradictionHandler,
    elements: number,
  ) {
    super();
    this.optionQueue = new PriorityQueue<MergeOption>(elements * 5 + 1, null);
  }

  get prefix(): string {
    return "MS  ";
  }

  get isLoggingEnabled(): boolean {
    return true;
  }

  removeLiveGroup(a: Group): void {
    this.log.send(`Completed group: ${a}`);
    a.live = false;
    this.liveGroups.delete(a);
    for (const c of containersOf(a)) {
      const csi = this.containerStates.get(c);
      csi?.contents.delete(a);
    }
  }

  removeLiveContainer(c: Rectangular): void {
    this.liveContainers.delete(c);
  }

  addOption(mo: MergeOption): boolean {
    const existing = this.bestOptions.get(mo.mk.key);
    if (existing == null || mo.compareTo(existing) === -1) {
      this.optionQueue.add(mo);
      this.bestOptions.set(mo.mk.key, mo);
      return true;
    }
    return false;
  }

  getBestOption(mk: MergeKey): MergeOption | null {
    return this.bestOptions.get(mk.key) ?? null;
  }

  nextMergeOptionNumber(): number {
    return this.nextMergeNumber++;
  }

  isLiveGroup(group: Group): boolean {
    return group.live;
  }

  addLiveGroup(group: Group): void {
    this.liveGroups.add(group);
    group.live = true;
  }

  /** Containers this group still has incomplete roles for. */
  containersFor(a: Group | null): Rectangular[] {
    if (a == null) return [];
    return containersOf(a);
  }

  /** Register group in container reverse index; ensure an orientation entry exists. */
  addGroupToContainer(toAdd: Group, c2: Rectangular, orientation?: ContainerOrientation): void {
    this.log.send("Mapping " + toAdd.groupNumber + " into container " + c2);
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
    const csi = this.getStateFor(c2);
    csi!.contents.add(toAdd);
  }

  removeGroupFromContainer(g: Group, c: Rectangular): void {
    const within = orientationFor(g, c);
    if (within == null) {
      throw new LogicException("Group not present in an existing container" + g);
    }
    stripContainer(g, c);
    const csi = this.containerStates.get(c);
    csi?.contents.delete(g);
  }

  override getStateFor(c2: Rectangular): ContainerStateInfo | null {
    let csi = super.getStateFor(c2);
    if (csi == null) {
      csi = new ContainerStateInfo(c2, this.containerStates);
      this.containerStates.set(c2, csi);
      for (const c of c2.getContents()) {
        if (isRectangular(c) && isConnected(c)) {
          const csi2 = this.getStateFor(c);
          if (csi2 != null) {
            csi.incompleteSubcontainers.add(c);
          }
        }
      }
    }
    return csi;
  }

  addLiveContainer(c: Rectangular): void {
    this.log.send(`Making container live:${c}`);
    this.liveContainers.add(c);
  }

  groupsCount(): number {
    return this.liveGroups.size;
  }

  hasRemainingMergeOptions(): boolean {
    return this.optionQueue.size() > 0;
  }

  nextMergeOption(): MergeOption | null {
    const mo = this.optionQueue.remove();
    this.bestOptions.delete(mo!.mk.key);
    return mo;
  }

  protected isLinkCounted(
    _from: Group | null,
    _to: Group | null,
    via: Group,
    _ld: LinkDetail | null,
  ): boolean {
    return via.isActive();
  }

  isContainerLive(container: Rectangular): boolean {
    return this.liveContainers.has(container);
  }

  /** True while the container is still incomplete (not done). */
  isContainerIncomplete(container: Rectangular): boolean {
    const csi = this.containerStates.get(container);
    return csi == null || !csi.done;
  }

  groups(): Set<Group> {
    return this.liveGroups;
  }
}
