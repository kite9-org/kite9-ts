import type { Deterministic, Direction, Layout, Rectangular } from "@kite9/model";
import type { Kite9Log } from "../../../../../logging/Kite9Log.js";
import type { LinkDetail, LinkManager, LinkProcessor } from "../../../links/LinkManager.js";
import type { CompoundGroup } from "./CompoundGroup.js";
import type { LeafGroup } from "./LeafGroup.js";

/**
 * Role of a group on one incomplete container.
 *
 * - `Direction` (L/R/U/D) — facing a container side: ports / `-dlN` ends / same-side compounds.
 * - `"body"` — ordered content inside the container (from `getLayout()` L/R/U/D chains).
 * - `"mixed"` — compound joined differing roles on that container (side↔body↔null completion).
 * - `null` — undirected ownership (hub / `-und` / bareleaf); no compass facing.
 */
export type ContainerOrientationDirection = Direction | "body" | "mixed" | null;

/**
 * Attachment to one incomplete container. One entry per container on a group.
 */
export type ContainerOrientation = {
  readonly container: Rectangular;
  readonly direction: ContainerOrientationDirection;
  /** Rank in the same-direction bucket (0-based), or null if unordered. */
  readonly order: number | null;
  /** Live groups with the same direction on this container. */
  readonly total: number;
  /** Leaf-groups aggregated in this group for this direction+container. */
  readonly count: number;
};

/**
 * Kotlin `sealed interface Group`. The `kind` discriminator stands in for `is LeafGroup` /
 * `is CompoundGroup` checks; see {@link isLeafGroup} and {@link isCompoundGroup}.
 */
export interface Group extends Deterministic {
  readonly kind: "leaf" | "compound";

  /**
   * Incomplete-container roles (empty = none left). See identifyCombinedGroupLayout hierarchy
   * and {@link ./container-orientation.ts}.
   */
  containerOrientations: ContainerOrientation[];

  /**
   * Unique number for this group
   */
  readonly groupNumber: number;

  /**
   * Either groupNumber (for a leaf) or the lowest group number of any contained
   * leaf.   This allows us to track "earlier" vs "later" elements defined in a
   * diagram
   */
  readonly groupOrdinal: number;

  /**
   * Number of leaf groups contained in this group
   */
  readonly size: number;

  processAllLeavingLinks(compound: boolean, mask: number, lp: LinkProcessor): void;

  getLink(g: Group): LinkDetail | null;

  readonly linkManager: LinkManager;

  processLowestLevelLinks(lp: LinkProcessor): void;

  addLeafGroupOrdinalsToSet(s: Set<number>): void;

  /**
   * Sorted list of leaf element numbers, used for comparing compound groups
   * easily (since you can use hashcode / equals)
   */
  readonly leafList: string;

  /**
   * Returns true if this group is lg, or it contains it somehow in the hierarchy
   */
  contains(lg: Group): boolean;

  /**
   * Returns the number of nested levels below this group
   */
  readonly height: number;

  /**
   * Dump group info to log
   */
  log(log: Kite9Log): void;

  layout: Layout | null;

  /**
   * In the merge pool (`MergeState.liveGroups`): still a merge candidate and a
   * countable link endpoint. Cleared when fully absorbed into parent(s); stays
   * set when kept for the other MergePlane after a one-axis merge.
   * Not used by layout (`completedGroups` is separate).
   */
  live: boolean;

  getParents(): ReadonlySet<Group>;

  /** Record a compound parent (idempotent). */
  addParent(parent: Group): void;

  hashCode(): number;
}

export function isLeafGroup(g: Group | null | undefined): g is LeafGroup {
  return g != null && g.kind === "leaf";
}

export function isCompoundGroup(g: Group | null | undefined): g is CompoundGroup {
  return g != null && g.kind === "compound";
}
