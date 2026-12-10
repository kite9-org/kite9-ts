import type { Rectangular } from "@kite9/model";
import { PriorityQueue } from "../../../../../common/algorithms/ssp/PriorityQueue.js";
import { kite9Log, type Kite9Log } from "../../../../../logging/Kite9Log.js";
import type { Logable } from "../../../../../logging/Logable.js";
import type { ContradictionHandler } from "../../../links/ContradictionHandler.js";
import type { LinkDetail } from "../../../links/LinkManager.js";
import { GroupResult } from "../../GroupResult.js";
import { containersOf } from "../group/container-orientation.js";
import type { Group } from "../group/Group.js";
import type { MergeKey } from "./MergeKey.js";
import type { MergeOption } from "./MergeOption.js";

export class BasicMergeState extends GroupResult implements Logable {
  readonly log: Kite9Log = kite9Log(this);

  protected readonly liveGroups: Set<Group> = new Set<Group>();

  /** options in processing order */
  protected readonly optionQueue: PriorityQueue<MergeOption>;

  /**
   * Dedup index keyed by {@link MergeKey.key} (unordered pair A–B).
   * Many generators can propose the same pair; only the better candidate (via
   * {@link MergeOption.compareTo}) is retained. Cleared when the option is
   * dequeued so a later proposal for the same key can re-enter.
   */
  protected readonly bestOptions: Map<string, MergeOption> = new Map();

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

  groupsCount(): number {
    return this.liveGroups.size;
  }

  hasRemainingMergeOptions(): boolean {
    return this.optionQueue.size() > 0;
  }

  nextMergeOption(): MergeOption | null {
    const mo = this.optionQueue.remove();
    if (mo == null) return null;
    this.bestOptions.delete(mo.mk.key);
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

  groups(): Set<Group> {
    return this.liveGroups;
  }
}
