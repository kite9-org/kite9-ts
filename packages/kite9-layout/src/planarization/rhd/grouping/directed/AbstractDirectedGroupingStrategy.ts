import {
  type DiagramElement,
  type GroupLinkNode,
  type Rectangular,
} from "@kite9/model";
import type { DiagramElementFactory } from "../../../../common/elements/factory/DiagramElementFactory.js";
import type { ContradictionHandler } from "../../links/ContradictionHandler.js";
import type { CompoundGroup } from "../basic/group/CompoundGroup.js";
import type { ContainerOrientation, Group } from "../basic/group/Group.js";
import type { LeafGroup } from "../basic/group/LeafGroup.js";
import type { MergeOption } from "../basic/merge/MergeOption.js";
import type { DirectedMergeState } from "./merge/DirectedMergeState.js";
import { DirectedMergeOption } from "./merge/DirectedMergeOption.js";
import { AbstractBasicGroupingStrategy } from "../basic/AbstractBasicGroupingStrategy.js";
import type { DirectedMergeScorer } from "./DirectedMergeScorer.js";
import type { DirectedGroupingStrategy } from "./DirectedGroupingStrategy.js";
import { BuddyHalfScorer } from "./rules/BuddyHalfScorer.js";
import { BuddyPerfectScorer } from "./rules/BuddyPerfectScorer.js";
import { ContainerCompletionScorer } from "./rules/ContainerCompletionScorer.js";
import { ContainerResidualScorer } from "./rules/ContainerResidualScorer.js";
import { DirectedMultiScorer } from "./rules/DirectedMultiScorer.js";
import { DirectedSingleScorer } from "./rules/DirectedSingleScorer.js";
import { SameOrientationScorer } from "./rules/SameOrientationScorer.js";
import { UndirectedAlignedScorer } from "./rules/UndirectedAlignedScorer.js";
import { UndirectedLinkedScorer } from "./rules/UndirectedLinkedScorer.js";
import { MergePlane } from "./merge/MergePlane.js";
import { DirectedCompoundGroup } from "./group/DirectedCompoundGroup.js";
import { DirectedGroupAxis } from "./group/DirectedGroupAxis.js";
import { DirectedLeafGroup } from "./group/DirectedLeafGroup.js";
import { DirectedLinkManager } from "./group/DirectedLinkManager.js";
import { removeOldGroups as removeOldGroupsHelper } from "./helpers/axisGroupRemoval.js";
import {
  checkGroupsContainersAreComplete,
  completeContainer as completeContainerHelper,
  initContained,
  isContainerComplete as isContainerCompleteHelper,
  isContainerCompleteInner as isContainerCompleteInnerHelper,
  isContainerMergeable as isContainerMergeableHelper,
  startContainerMergeBody,
  updateContainers,
  type ContainerLifecycleHost,
} from "./helpers/containerLifecycle.js";
import { identifyCombinedGroupLayout } from "./helpers/identifyCombinedGroupLayout.js";
import {
  canGroupsMerge as canGroupsMergeHelper,
  getWorkingGroup as getWorkingGroupHelper,
} from "./helpers/mergeable.js";

/**
 * For directed merges, this strategy allows groups to be created which run x-axis-first
 * merging and y-axis-first merging, and then once directed merges are exhausted for both,
 * combines them together.
 *
 * Layout identification, container lifecycle, and axis-parent teardown live under
 * `helpers/`.
 *
 * @author robmoffat
 */
export abstract class AbstractDirectedGroupingStrategy
  extends AbstractBasicGroupingStrategy
  implements DirectedGroupingStrategy, ContainerLifecycleHost
{
  static LAST_MERGE_DEBUG: string | null = null;

  /**
   * Sorted ascending by {@link DirectedMergeScorer.minimumPossibleScore} in the
   * constructor so short-circuit when floor >= best stays correct.
   */
  protected readonly scorers: DirectedMergeScorer[] = [
    new SameOrientationScorer(true),
    new ContainerCompletionScorer(true),
    new DirectedSingleScorer(true),
    new BuddyPerfectScorer(true),
    new DirectedMultiScorer(true),
    new SameOrientationScorer(false),
    new ContainerCompletionScorer(false),
    new DirectedSingleScorer(false),
    new BuddyPerfectScorer(false),
    new DirectedMultiScorer(false),
    new BuddyHalfScorer(true),
    new BuddyHalfScorer(false),
    new UndirectedLinkedScorer(),
    new UndirectedAlignedScorer(),
    new ContainerResidualScorer(),
  ];

  constructor(
    top: DiagramElement,
    elements: number,
    ch: ContradictionHandler,
    ef: DiagramElementFactory<unknown>,
    readonly ms: DirectedMergeState,
  ) {
    super(top, elements, ch, ef);
    this.scorers.sort(
      (a, b) => a.minimumPossibleScore() - b.minimumPossibleScore(),
    );
    if (!this.log.go()) {
      AbstractDirectedGroupingStrategy.LAST_MERGE_DEBUG = "";
    } else {
      AbstractDirectedGroupingStrategy.LAST_MERGE_DEBUG = null;
    }
  }

  /**
   * Actually does the merge suggested by the merge option, replacing the individual groups with a
   * compound group.
   */
  protected performMerge(ms: DirectedMergeState, mo: DirectedMergeOption): void {
    if (mo.priority >= AbstractBasicGroupingStrategy.ILLEGAL_PRIORITY) {
      this.log.error(this.log.go() ? null : `Merging: ${mo}`);
    } else {
      this.log.send(this.log.go() ? null : `Merging: ${mo}`);
    }
    const combined = this.createMergedCompoundGroup(ms, mo);
    this.doCompoundGroupInsertion(ms, combined, false);
  }

  /**
   * Plane precheck + scorers for a directed option (identity base from basic layer).
   */
  protected scoreMergeOption(mo: DirectedMergeOption, ms: DirectedMergeState): number {
    const base = super.canGroupsMerge(
      mo.mk.a,
      mo.mk.b,
      ms,
      mo.alignedGroup,
      mo.alignedDirection,
    );
    return canGroupsMergeHelper(mo, ms, this.scorers, base);
  }

  protected doCompoundGroupInsertion(
    ms: DirectedMergeState,
    combined: CompoundGroup,
    skipContainerCompletionCheck: boolean,
  ): void {
    updateContainers(combined, ms, this);
    this.removeOldGroups(ms, combined);
    this.handleReferences(combined);
    this.introduceCombinedGroup(ms, combined);
    if (!skipContainerCompletionCheck) {
      checkGroupsContainersAreComplete(this, combined, ms);
    }
  }

  /** Performs the functions needed to add the new compound group to the merge state */
  protected abstract introduceCombinedGroup(ms: DirectedMergeState, combined: CompoundGroup): void;

  protected isContainerComplete(c: Rectangular, ms: DirectedMergeState, mp: MergePlane): boolean {
    return isContainerCompleteHelper(this, c, ms, mp);
  }

  protected isContainerMergeable(c: Rectangular, ms: DirectedMergeState, mp: MergePlane): boolean {
    return isContainerMergeableHelper(c, ms, mp);
  }

  protected completeContainer(ms: DirectedMergeState, c: Rectangular, mp: MergePlane): void {
    completeContainerHelper(this, ms, c, mp);
  }

  startContainerMerge(ms: DirectedMergeState, c: Rectangular, mp: MergePlane): void {
    startContainerMergeBody(this, ms, c, mp);
  }

  getWorkingGroup(groupIn: Group | null): Group | null {
    return getWorkingGroupHelper(groupIn);
  }

  protected preMergeInitialisation(ms: DirectedMergeState): void {
    ms.indexSidePeers(this.allGroups);
    for (const g of this.allGroups) {
      initContained(ms, [], g);
    }
    const bottomLevelContainers = [...ms.getContainers()];
    for (const c of bottomLevelContainers) {
      ms.ensureAllPlanes(c);
    }
    // Containers start in UNDIRECTED mode only; X/Y go live via switchContainerMode.
    if (bottomLevelContainers.length > 0) {
      for (const c of bottomLevelContainers) {
        const mp = MergePlane.UNDIRECTED;
        if (this.isContainerMergeable(c, ms, mp)) {
          this.startContainerMerge(ms, c, mp);
        }
        if (this.isContainerComplete(c, ms, mp)) {
          this.completeContainer(ms, c, mp);
        }
      }
    } else if (this.allGroups.size === 1) {
      ms.addLiveGroup(this.allGroups.values().next().value!);
    }
  }

  groupChangedContainer(_ms: DirectedMergeState, g: Group): void {
    g.linkManager.notifyContainerChange();
    g.processAllLeavingLinks(true, g.linkManager.allMask(), {
      process: (_originatingGroup, destinationGroup, _ld) => {
        destinationGroup.linkManager.notifyContainerChange(g);
      },
    });
  }

  protected createMergedCompoundGroup(
    ms: DirectedMergeState,
    mo: DirectedMergeOption,
  ): CompoundGroup {
    // X∪Y: overrideMergePlane is UNDIRECTED; same leaves → treatAsLeaf + size of one side.
    const axisCombine = mo.overrideMergePlane === MergePlane.UNDIRECTED;
    const out = this.createCompoundGroup(
      mo.mk.a,
      mo.mk.b,
      axisCombine,
      mo,
      axisCombine ? mo.mk.a.size : undefined,
    );
    identifyCombinedGroupLayout(out, ms, mo);

    this.log.send(
      this.log.go()
        ? null
        : `Compound Group ${out.groupNumber} created: \n\t${out.a}\n\t${out.b}\n\t${out.layout} aligned=${out.aligned}\n\taxis:${DirectedGroupAxis.getState(out)}\n\tlinks:`,
      (out.linkManager as DirectedLinkManager).links,
    );

    this.writeGroup(out, mo);
    return out;
  }

  protected writeGroup(g: CompoundGroup, mo: DirectedMergeOption): void {
    if (!this.log.go()) {
      AbstractDirectedGroupingStrategy.LAST_MERGE_DEBUG = `${AbstractDirectedGroupingStrategy.LAST_MERGE_DEBUG}${g.groupNumber}\t${g.a}\t${g.b}\t${DirectedGroupAxis.getState(g)}\t${mo.priority}\n`;
    }
  }

  protected removeOldGroups(ms: DirectedMergeState, combined: CompoundGroup): void {
    removeOldGroupsHelper(this, ms, combined);
  }

  override createLeafGroup(
    gln: GroupLinkNode,
    orientation: ContainerOrientation,
  ): LeafGroup {
    this.containerCount++;
    const out = new DirectedLeafGroup(
      gln,
      this.groupCount,
      this.nextHashCode(),
      this.log,
      this.ms,
      orientation,
    );
    this.groupCount++;
    this.allGroups.add(out);
    return out;
  }

  override createCompoundGroup(
    a: Group,
    b: Group,
    treatAsLeaf: boolean,
    mo: MergeOption | null,
    size: number = a.size + b.size,
  ): CompoundGroup {
    // this is done so that a different compound group containing the same leaves can
    // occupy the same position in a hashmap
    const hashCode = !treatAsLeaf
      ? (a.hashCode() + b.hashCode()) | 0
      : this.nextHashCode();
    const directed = mo instanceof DirectedMergeOption ? mo : null;
    const out = new DirectedCompoundGroup(
      a,
      b,
      treatAsLeaf,
      this.groupCount,
      size,
      hashCode,
      this.ms,
      this.log,
      directed?.alignedDirection ?? null,
      mo?.priority ?? null,
      directed?.overrideMergePlane ?? null,
    );
    this.groupCount++;
    return out;
  }

  isContainerCompleteInner(
    c: Rectangular,
    ms: DirectedMergeState,
    mp: MergePlane,
  ): boolean {
    return isContainerCompleteInnerHelper(c, ms, mp);
  }
}
