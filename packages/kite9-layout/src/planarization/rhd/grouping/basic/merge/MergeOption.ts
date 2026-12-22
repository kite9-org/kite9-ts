import type { Comparable } from "@kite9/model";
import type { Group } from "../group/Group.js";
import { MergeKey } from "./MergeKey.js";

function cmp(a: number, b: number): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Holds details about a potential merge. Best merges are done first. Because merge options are used
 * in priority queues, they should not be altered while the object is in the queue.
 *
 * Axis / buddy / metrics live on {@link DirectedMergeOption}.
 */
export class MergeOption implements Comparable<MergeOption> {
  mk: MergeKey;

  /** Higher numbers indicate worse priority. 100 or more is illegal. */
  private _priority: number;

  constructor(
    a: Group,
    b: Group,
    readonly number: number,
    public p: number,
  ) {
    this.mk = new MergeKey(a, b);
    this._priority = p;
  }

  get priority(): number {
    return this._priority;
  }

  /**
   * WARNING: this should only be called if the merge option has been removed from the merge
   * state.
   */
  resetPriority(p: number): void {
    this._priority = p;
  }

  compareTo(other: MergeOption): number {
    if (this.priority !== other.priority) {
      return cmp(this.priority, other.priority);
    }
    return cmp(this.number, other.number);
  }

  toString(): string {
    return (
      "[MO: " +
      this.number +
      " " +
      this.mk.a.groupNumber +
      "(" +
      this.mk.a.size +
      ")  " +
      this.mk.b.groupNumber +
      "(" +
      this.mk.b.size +
      "): p=" +
      this.priority +
      "]"
    );
  }
}
