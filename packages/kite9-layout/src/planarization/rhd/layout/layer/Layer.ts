/**
 * One unordered H or V layer as a constrained position node.
 *
 * Increasing-direction constraint logic adapted from
 * `common/algorithms/so/SingleDirection` (not a Slideable subclass).
 */

import { LogicException } from "../../../../logging/LogicException.js";

/** Cycle probe for `canAddBefore` (copied from SO QuitOnChange). */
class QuitOnChange {
  on: Layer | null = null;
}

/**
 * Placement layer: forward “before” constraints push later layers to
 * `position >= this.position + 1`.
 */
export class Layer {
  private _position = 0;

  /** Layers that must sit at least one rank ahead of this one. */
  readonly forward: Set<Layer> = new Set();

  private cachePosition: number | null = null;
  private cacheItem: object | null = null;

  constructor(
    /** Index in the unordered H or V layer list. */
    readonly index: number,
    /** Axis size — max recursion depth for constraint updates. */
    private readonly axisSize: number,
  ) {}

  get position(): number {
    return this._position;
  }

  /** Copy of live position and outgoing before-edges, for trial apply. */
  snapshot(): { position: number; forward: Layer[] } {
    return { position: this._position, forward: [...this.forward] };
  }

  /** Restore a snapshot and drop the cycle-probe cache. */
  restore(snap: { position: number; forward: readonly Layer[] }): void {
    this._position = snap.position;
    this.forward.clear();
    for (const layer of snap.forward) this.forward.add(layer);
    this.cachePosition = null;
    this.cacheItem = null;
  }

  /**
   * Place `other` after this layer by at least one rank
   * (`other.position >= this.position + 1`).
   */
  addBefore(other: Layer): void {
    if (this.forward.has(other)) return;
    this.forward.add(other);
    this.update(this._position, null, true, 0);
  }

  canAddBefore(other: Layer): boolean {
    if (this.forward.has(other)) return true;
    const qoc = new QuitOnChange();
    qoc.on = this;
    const curPos = this._position;
    this.update(curPos, qoc, false, 0);
    return other.update(curPos + 1, qoc, true, 0);
  }

  private update(
    newPos: number,
    ci: object | null,
    changedConstraints: boolean,
    depth: number,
  ): boolean {
    const maxDepth = this.axisSize;
    if (depth > maxDepth && depth > 20) {
      throw new LogicException(`Depth exceeded.  Gave up on ${this}`);
    }
    try {
      if (
        this.cacheItem === ci &&
        ci instanceof QuitOnChange &&
        ci.on === this
      ) {
        return this.cachePosition! >= newPos;
      }
      if (this.cacheItem !== ci) {
        this.cacheItem = ci;
        this.cachePosition = this._position;
      }
      const moved =
        this.cachePosition == null || this.cachePosition < newPos;
      let ok = true;
      if (moved || changedConstraints) {
        this.cachePosition = newPos;
        for (const fwd of this.forward) {
          ok =
            ok &&
            fwd.update(this.cachePosition + 1, ci, false, depth + 1);
        }
        if (ci == null) {
          this._position = this.cachePosition;
        }
      }
      return ok;
    } catch (e) {
      throw new LogicException(
        `Couldn't adjust layer ${this.index} pos: ${this._position} cachePos: ${this.cachePosition}`,
        e,
      );
    }
  }

  toString(): string {
    return `Layer(${this.index}@${this._position})`;
  }
}
