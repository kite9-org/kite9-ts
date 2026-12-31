/**
 * Indented compound-group tree (same lines as the `NGA ` log).
 */

import { fusesLayers } from "../../grouping/basic/group/CompoundGroup.js";
import { formatOrientations } from "../../grouping/basic/group/container-orientation.js";
import {
  isCompoundGroup,
  type Group,
} from "../../grouping/basic/group/Group.js";
import { DirectedGroupAxis } from "../../grouping/directed/group/DirectedGroupAxis.js";

export function formatGroupTree(
  top: Group | undefined,
  position?: ReadonlyMap<number, { x: number; y: number }>,
): string {
  if (!top) return "";
  const lines: string[] = [];
  appendGroupTree(top, 1, position, lines);
  return lines.join("\n");
}

function appendGroupTree(
  g: Group,
  spc: number,
  position: ReadonlyMap<number, { x: number; y: number }> | undefined,
  lines: string[],
): void {
  const indent = " ".repeat(spc);
  if (isCompoundGroup(g)) {
    const layers = fusesLayers(g) ? "layers " : "       ";
    const lr = g.layout != null ? "LR " : " ";
    const purpose = g.getLayoutPurpose() ?? "null";
    const pri = g.mergePriority != null ? `pri=${g.mergePriority}` : "pri=-";
    const orients = formatOrientations(g.containerOrientations);
    lines.push(
      `${indent}${g.groupNumber} ${DirectedGroupAxis.getState(g)}   ${g.layout} ${layers} ${purpose} ${pri} ${lr}${g.a.groupNumber} ${g.b.groupNumber}${orients ? ` ${orients}` : ""}`,
    );
    appendGroupTree(g.a, spc + 1, position, lines);
    appendGroupTree(g.b, spc + 1, position, lines);
    return;
  }
  const pos = position?.get(g.groupNumber);
  const cell = pos != null ? `${pos.x},${pos.y}` : "?";
  lines.push(
    `${indent}${g.groupNumber} ${g.toString()} @${cell} l=${g.linkManager.linkCount}`,
  );
}
