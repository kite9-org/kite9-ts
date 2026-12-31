import type { DiagramElement, GroupLinkNode } from "@kite9/model";
import type { DiagramElementFactory } from "../../../../common/elements/factory/DiagramElementFactory.js";
import { kite9Log, type Kite9Log } from "../../../../logging/Kite9Log.js";
import type { Logable } from "../../../../logging/Logable.js";
import type { ContradictionHandler } from "../../links/ContradictionHandler.js";
import type { GroupingStrategy } from "./GroupingStrategy.js";
import type { GroupResult } from "../GroupResult.js";
import type { CompoundGroup } from "./group/CompoundGroup.js";
import type { ContainerOrientation, Group } from "./group/Group.js";
import type { LeafGroup } from "./group/LeafGroup.js";
import type { BasicMergeState } from "./merge/BasicMergeState.js";
import type { MergeOption } from "./merge/MergeOption.js";

/**
 * Axis-agnostic grouping strategy base: leaf set / counters, priorities, identity
 * check, and link reference updates after a compound is formed.
 *
 * Plane-aware merge / container lifecycle lives in
 * `directed/AbstractDirectedGroupingStrategy`. Diagram leaf walk is {@link GroupPhase}.
 *
 * @author robmoffat
 */
export abstract class AbstractBasicGroupingStrategy implements GroupingStrategy, Logable {
  static readonly ILLEGAL_PRIORITY = 1000;
  static readonly INVALID_MERGE = -1;

  readonly log: Kite9Log = kite9Log(this);
  readonly allGroups: Set<LeafGroup> = new Set();
  groupCount = 0;
  containerCount = 0;

  constructor(
    readonly top: DiagramElement,
    readonly elements: number,
    readonly ch: ContradictionHandler,
    public ef: DiagramElementFactory<unknown>,
  ) {}

  get prefix(): string {
    return "GS  ";
  }

  get isLoggingEnabled(): boolean {
    return true;
  }

  /** Signed 32-bit hash seed for new groups. */
  protected nextHashCode(): number {
    return (Math.random() * 0x100000000) | 0;
  }

  abstract group(): GroupResult;

  abstract createLeafGroup(
    gln: GroupLinkNode,
    orientation: ContainerOrientation,
  ): LeafGroup;

  abstract createCompoundGroup(
    a: Group,
    b: Group,
    treatAsLeaf: boolean,
    mo: MergeOption | null,
    size?: number,
  ): CompoundGroup;

  /**
   * Throws out any merge options that don't make sense.
   *
   * Priority is returned, or {@link INVALID_MERGE} if the merge is irrelevant.
   */
  canGroupsMerge(a: Group, b: Group, _ms: BasicMergeState): number {
    return a === b ? AbstractBasicGroupingStrategy.INVALID_MERGE : 0;
  }

  /** This works out how to handle references going to the components of a new compound group. */
  protected handleReferences(group: CompoundGroup): void {
    const a = group.a;
    const b = group.b;
    group.processAllLeavingLinks(true, group.linkManager.allMask(), {
      process: (_originatingGroup, destinationGroup, _ld) => {
        // Non-live leaves (not yet started on this container plane) still need
        // the compound rewrite so a later plane commit keeps a mutual neighbour.
        if (
          destinationGroup.live ||
          destinationGroup.getLink(a) != null ||
          destinationGroup.getLink(b) != null
        ) {
          destinationGroup.linkManager.notifyMerge(group, a.live, b.live);
        }
      },
    });
  }
}
