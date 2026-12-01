/**
 * One unordered H or V layer as a constrained position node.
 *
 * Increasing-direction constraint logic copied from
 * `common/algorithms/so/SingleDirection` (not a Slideable subclass).
 */

import { LogicException } from "../../../logging/LogicException.js";

/** Cycle probe for `canAddBefore` (copied from SO QuitOnChange). */
class QuitOnChange {
  on: Layer | null = null;
}

/**
 * Placement layer: forward “before” constraints push later layers to
 * `position >= this.position + dist`.
 */
export class Layer {
  private _position = 0;

  /** Later layers and minimum distance ahead. */
  readonly forward: Map<Layer, number> = new Map();
  /** Earlier layers and distance behind (kept for SO parity / push). */
  readonly backward: Map<Layer, number> = new Map();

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

  /**
   * Place `other` after this layer by at least one rank
   * (`other.position >= this.position + 1`).
   */
  addBefore(other: Layer): void {
    this.addForwardConstraint(other, 1);
  }

  canAddBefore(other: Layer): boolean {
    return this.canAddForwardConstraint(other, 1);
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
        for (const [fwd, dist] of this.forward) {
          ok =
            ok &&
            fwd.update(this.cachePosition + dist, ci, false, depth + 1);
        }
        for (const [bck, dist] of this.backward) {
          ok =
            ok &&
            bck.update(this.cachePosition - dist, ci, false, depth + 1);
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

  private canAddForwardConstraint(to: Layer, distance: number): boolean {
    const existing = this.forward.get(to);
    const qoc = new QuitOnChange();
    qoc.on = this;
    if (existing === undefined || existing < distance) {
      const curPos = this._position;
      this.update(curPos, qoc, false, 0);
      return to.update(curPos + distance, qoc, true, 0);
    }
    return true;
  }

  private addForwardConstraint(to: Layer, distance: number): void {
    const existing = this.forward.get(to);
    if (existing === undefined || existing < distance) {
      this.forward.set(to, distance);
      this.update(this._position, null, true, 0);
    }
  }

  toString(): string {
    return `Layer(${this.index}@${this._position})`;
  }
}
