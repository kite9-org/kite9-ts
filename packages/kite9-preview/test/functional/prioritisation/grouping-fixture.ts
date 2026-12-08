import { Direction, reverseDirection, type Layout, type Rectangular } from "@kite9/model";
import { Kite9LogFactory } from "../../../../kite9-layout/src/logging/Kite9Log.js";
import { NullKite9Log } from "../../../../kite9-layout/src/logging/NullKite9Log.js";
import type { Group } from "../../../../kite9-layout/src/planarization/rhd/grouping/basic/group/Group.js";
import type { BasicMergeState } from "../../../../kite9-layout/src/planarization/rhd/grouping/basic/merge/BasicMergeState.js";
import { MergeOption } from "../../../../kite9-layout/src/planarization/rhd/grouping/basic/merge/MergeOption.js";
import { MergePlane } from "../../../../kite9-layout/src/planarization/rhd/grouping/directed/MergePlane.js";
import { DirectedGroupAxis } from "../../../../kite9-layout/src/planarization/rhd/grouping/directed/group/DirectedGroupAxis.js";
import { GeneratorBasedGroupingStrategyImpl } from "../../../../kite9-layout/src/planarization/rhd/grouping/generators/GeneratorBasedGroupingStrategyImpl.js";
import { BasicContradictionHandler } from "../../../../kite9-layout/src/planarization/rhd/links/BasicContradictionHandler.js";
import { stubConnected, stubDiagram } from "../../../../kite9-layout/test/helpers/stubs.js";

function unusedFactory(): never {
  throw new Error("The grouping fixture supplies working groups directly");
}

/**
 * Builds a snapshot of the working groups, then runs the real scoring and merge code.
 * The full leaf order lives in the test separately from the visible group links.
 */
export class GroupingFixture extends GeneratorBasedGroupingStrategyImpl {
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
    this.ms.addLiveContainer(root);
    this.setupMergeState(this.ms);
  }

  container(id: string): Rectangular {
    const container = stubConnected(id);
    container._container = this.root;
    this.ms.addLiveContainer(container);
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
    this.identifyGroupDirection(compound, this.ms);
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
    return this.canGroupsMerge(a, b, this.ms, hub, side);
  }

  cut(a: Group, b: Group, side: Direction | null = null) {
    const score = this.priority(a, b, null, side);
    const option = new MergeOption(a, b, 0, score, null, side);
    return this.createMergedCompoundGroup(this.ms, option);
  }

  runOnlyQueuedPair(a: Group, b: Group): Group[] {
    this.ms.addLiveGroup(a);
    this.ms.addLiveGroup(b);
    this.addMergeOption(a, b, null, null, Number.POSITIVE_INFINITY, this.ms);
    this.group();
    return [...this.ms.groups()];
  }

  protected override setupMergeState(ms: BasicMergeState): void {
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
