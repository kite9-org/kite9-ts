/**
 * Indented compound-group tree (same lines as the `NGA ` log).
 */

import {
  isCompoundGroup,
  type Group,
} from "../grouping/basic/group/Group.js";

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
    const aligned = g.aligned ? "aligned" : "       ";
    const lr = g.axis.isLayoutRequired ? "LR " : " ";
    const setPoint = g.getLayoutSetPoint() ?? "null";
    const pri = g.mergePriority != null ? `pri=${g.mergePriority}` : "pri=-";
    const side = g.containerOrientations
      .map(
        (o) =>
          ` c: ${o.container.getID()}${o.direction != null ? ` side: ${o.direction}` : ""}${o.order != null ? ` ord:${o.order}` : ""}`,
      )
      .join("");
    lines.push(
      `${indent}${g.groupNumber} ${g.axis}   ${g.layout} ${aligned} ${setPoint} ${pri} ${lr}${g.a.groupNumber} ${g.b.groupNumber}${side}`,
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
