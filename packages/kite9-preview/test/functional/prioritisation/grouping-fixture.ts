import { Direction, reverseDirection, type Layout, type Rectangular } from "@kite9/model";
import { Kite9LogFactory } from "../../../../kite9-layout/src/logging/Kite9Log.js";
import { NullKite9Log } from "../../../../kite9-layout/src/logging/NullKite9Log.js";
import type { Group } from "../../../../kite9-layout/src/planarization/rhd/grouping/basic/group/Group.js";
import { DirectedMergeOption } from "../../../../kite9-layout/src/planarization/rhd/grouping/directed/merge/DirectedMergeOption.js";
import type { DirectedMergeState } from "../../../../kite9-layout/src/planarization/rhd/grouping/directed/merge/DirectedMergeState.js";
import {
  ALL_MERGE_PLANES,
  MergePlane,
} from "../../../../kite9-layout/src/planarization/rhd/grouping/directed/merge/MergePlane.js";
import { DirectedGroupAxis } from "../../../../kite9-layout/src/planarization/rhd/grouping/directed/group/DirectedGroupAxis.js";
import { identifyCombinedGroupLayout } from "../../../../kite9-layout/src/planarization/rhd/grouping/directed/helpers/identifyCombinedGroupLayout.js";
import { GeneratorGroupingStrategyImpl } from "../../../../kite9-layout/src/planarization/rhd/grouping/generator/GeneratorGroupingStrategyImpl.js";
import { BasicContradictionHandler } from "../../../../kite9-layout/src/planarization/rhd/links/BasicContradictionHandler.js";
import { stubConnected, stubDiagram } from "../../../../kite9-layout/test/helpers/stubs.js";

function unusedFactory(): never {
  throw new Error("The grouping fixture supplies working groups directly");
}

/**
 * Builds a snapshot of the working groups, then runs the real scoring and merge code.
 * The full leaf order lives in the test separately from the visible group links.
 */
export class GroupingFixture extends GeneratorGroupingStrategyImpl {
  readonly root: Rectangular;
  private rulesReady = false;

  constructor(layout?: Layout) {
    Kite9LogFactory.factory ??= () => new NullKite9Log();
    const root = stubDiagram([], [], layout);
    super(root, 16, new BasicContradictionHandler(), {
      setElementContext: unusedFactory,
      createDiagramElement: unusedFactory,
      createTemporaryConnected: unusedFactory,
    });
    this.root = root;
    for (const mp of ALL_MERGE_PLANES) {
      this.ms.addLiveContainer(root, mp);
    }
    this.setupMergeState(this.ms);
  }

  container(id: string): Rectangular {
    const container = stubConnected(id);
    container._container = this.root;
    for (const mp of ALL_MERGE_PLANES) {
      this.ms.addLiveContainer(container, mp);
    }
    return container;
  }

  leaf(id: string, plane: MergePlane, container = this.root, side: Direction | null = null) {
    const node = stubConnected(id);
    node._container = container;
    const group = this.createLeafGroup(node, {
      container,
      direction: side,
      order: null,
      total: 1,
      count: 1,
    });
    DirectedGroupAxis.getType(group).state = plane;
    for (const o of group.containerOrientations) {
      this.ms.addGroupToContainer(group, o.container, o);
    }
    return group;
  }

  compound(a: Group, b: Group) {
    const compound = this.createCompoundGroup(a, b, false, null);
    identifyCombinedGroupLayout(compound, this.ms);
    for (const o of compound.containerOrientations) {
      this.ms.addGroupToContainer(compound, o.container, o);
    }
    if (compound.containerOrientations.length === 0) {
      this.ms.addGroupToContainer(compound, this.root);
    }
    return compound;
  }

  link(a: Group, b: Group, direction: Direction | null, ordering = false) {
    a.linkManager.sortLink(direction, b, 1, ordering, 0, []);
    b.linkManager.sortLink(reverseDirection(direction), a, 1, ordering, 0, []);
  }

  priority(a: Group, b: Group, hub: Group | null = null, side: Direction | null = null) {
    const mo = new DirectedMergeOption(a, b, 0, 0, hub, side);
    return this.scoreMergeOption(mo, this.ms);
  }

  cut(a: Group, b: Group, side: Direction | null = null) {
    const mo = new DirectedMergeOption(a, b, 0, 0, null, side);
    mo.resetPriority(this.scoreMergeOption(mo, this.ms));
    return this.createMergedCompoundGroup(this.ms, mo);
  }

  runOnlyQueuedPair(a: Group, b: Group): Group[] {
    this.ms.addLiveGroup(a);
    this.ms.addLiveGroup(b);
    this.addMergeOption(a, b, null, null, Number.POSITIVE_INFINITY, this.ms);
    this.group();
    return [...this.ms.groups()];
  }

  protected override setupMergeState(ms: DirectedMergeState): void {
    if (this.rulesReady) return;
    super.setupMergeState(ms);
    this.rulesReady = true;
  }

  // The caller supplies the only candidate; don't generate alternatives or rebuild the snapshot.
  protected override preMergeInitialisation(): void {}
  override createMergeOptions(): void {}
}

type Requirement = readonly [from: string, to: string];

export function requiredPath(
  requirements: readonly Requirement[],
  from: string,
  to: string,
  { skipDirect = false } = {},
): string[] | undefined {
  const queue = [[from]];
  const seen = new Set([from]);
  for (const path of queue) {
    for (const [a, b] of requirements) {
      if (a !== path.at(-1) || (skipDirect && a === from && b === to)) continue;
      if (b === to) return [...path, b];
      if (!seen.has(b)) {
        seen.add(b);
        queue.push([...path, b]);
      }
    }
  }
}
