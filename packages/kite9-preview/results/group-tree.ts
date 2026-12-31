/** Parse the NGA group tree and bound each compound by its descendant leaves. */

import type { PlacementLeaf } from "@kite9/model";

export type GroupAxis = "UNDIRECTED" | "X_FIRST_MERGE" | "Y_FIRST_MERGE";

export type OverlayGroup = {
  number: number;
  axis: GroupAxis;
  /** Same-axis nesting depth; 0 is the outermost compound on that axis. */
  depth: number;
  layout: string;
  priority: string;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
};

type TreeNode = {
  number: number;
  axis: GroupAxis | null;
  layout: string;
  priority: string;
  indent: number;
  children: TreeNode[];
};

const COMPOUND_LINE =
  /^(\s*)(\d+)\s+(UNDIRECTED|X_FIRST_MERGE|Y_FIRST_MERGE)\s+(\S+)/;
const PRIORITY = /\bpri=(-|\d+)\b/;
const LEAF_LINE = /^(\s*)(\d+)\b/;

export function parseGroupTree(log: string): TreeNode[] {
  const roots: TreeNode[] = [];
  const stack: TreeNode[] = [];
  for (const raw of log.split("\n")) {
    const line = raw.replace(/\s+$/, "");
    if (!line.trim()) continue;
    const compound = line.match(COMPOUND_LINE);
    const leaf = compound ? null : line.match(LEAF_LINE);
    if (!compound && !leaf) continue;
    const indent = (compound ?? leaf)![1]!.length;
    const pri = compound ? line.match(PRIORITY) : null;
    const node: TreeNode = {
      number: Number((compound ?? leaf)![2]),
      axis: compound ? (compound[3] as GroupAxis) : null,
      layout: compound ? compound[4]! : "",
      priority: pri ? pri[1]! : "",
      indent,
      children: [],
    };
    while (stack.length > 0 && stack[stack.length - 1]!.indent >= indent) {
      stack.pop();
    }
    const parent = stack[stack.length - 1];
    if (parent) parent.children.push(node);
    else roots.push(node);
    stack.push(node);
  }
  return roots;
}

function descendantLeafNumbers(node: TreeNode, out: number[]): void {
  if (node.axis == null) {
    out.push(node.number);
    return;
  }
  for (const child of node.children) descendantLeafNumbers(child, out);
}

function unionLeaves(
  numbers: readonly number[],
  leaves: ReadonlyMap<number, PlacementLeaf>,
): { minX: number; minY: number; maxX: number; maxY: number } | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let found = false;
  for (const n of numbers) {
    const leaf = leaves.get(n);
    if (!leaf) continue;
    found = true;
    minX = Math.min(minX, leaf.minX);
    minY = Math.min(minY, leaf.minY);
    maxX = Math.max(maxX, leaf.maxX);
    maxY = Math.max(maxY, leaf.maxY);
  }
  return found ? { minX, minY, maxX, maxY } : null;
}

/** Compound bounds for overlay, nested by same-axis depth. */
export function overlayGroupsFromLog(
  log: string,
  leafList: readonly PlacementLeaf[],
): OverlayGroup[] {
  const leaves = new Map(leafList.map((leaf) => [leaf.groupNumber, leaf]));
  const roots = parseGroupTree(log);
  const out: OverlayGroup[] = [];

  const walk = (node: TreeNode, depthByAxis: Map<GroupAxis, number>): void => {
    if (node.axis != null) {
      const depth = depthByAxis.get(node.axis) ?? 0;
      const nums: number[] = [];
      descendantLeafNumbers(node, nums);
      const box = unionLeaves(nums, leaves);
      if (box) {
        out.push({
          number: node.number,
          axis: node.axis,
          depth,
          layout: node.layout,
          priority: node.priority,
          ...box,
        });
      }
      const next = new Map(depthByAxis);
      next.set(node.axis, depth + 1);
      for (const child of node.children) walk(child, next);
      return;
    }
    for (const child of node.children) walk(child, depthByAxis);
  };

  for (const root of roots) walk(root, new Map());
  return out;
}
