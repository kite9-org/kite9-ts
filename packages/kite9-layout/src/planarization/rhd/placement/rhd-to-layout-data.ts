/**
 * RHD placement → {@link LayoutData}: consume densified layer result from layoutRhd.
 */

import {
  Layout,
  type LayoutData,
  type LayoutPlacement,
  type PlacementCompoundLayout,
  type PlacementDebug,
  type PlacementLayer,
  type PlacementLeaf,
} from "@kite9/model";
import { isConnectedRectangular } from "../../../common/elements/TypeGuards.js";
import type { LayoutResult } from "../../../layout.js";
import { LogicException } from "../../../logging/LogicException.js";
import {
  isCompoundGroup,
  isLeafGroup,
  type Group,
} from "../grouping/basic/group/Group.js";
import type { LeafGroup } from "../grouping/basic/group/LeafGroup.js";
import { ConnectedGroupLinkNode } from "../grouping/ConnectedGroupLinkNode.js";
import type { LayerPlacementResult } from "../layout/LayerPlacementContext.js";
import { bucketsToLeafLayers } from "../layout/LayerPlacementContext.js";
import { collectAllLeaves } from "./collect-link-layers.js";

type LeafBox = {
  id: string;
  cols: number[];
  rows: number[];
  shrinkToCell: boolean;
};

function leafLabel(group: LeafGroup): string {
  let id = `g${group.groupNumber}`;
  const connected = group.connected;
  if (connected != null) {
    id += `(${connected.getID()})`;
  }
  return id;
}

function leafFromOrderedLayers(
  group: LeafGroup,
  col: number,
  row: number,
): PlacementLeaf {
  const connected = group.connected;
  const container = group.container;
  return {
    label: leafLabel(group),
    groupNumber: group.groupNumber,
    connectedId: connected != null ? connected.getID() : null,
    containerId: container != null ? container.getID() : null,
    minX: col,
    minY: row,
    maxX: col + 1,
    maxY: row + 1,
    width: 1,
    height: 1,
    centerX: col + 0.5,
    centerY: row + 0.5,
  };
}

function toPlacementLayers(layers: LeafGroup[][]): PlacementLayer[] {
  return layers.map((leaves, index) => ({
    index,
    labels: leaves
      .slice()
      .sort((a, b) => a.groupNumber - b.groupNumber)
      .map(leafLabel),
  }));
}

function appendLayoutResultLog(
  g: Group,
  spc: number,
  placement: LayerPlacementResult,
  lines: string[],
): void {
  const indent = " ".repeat(spc);
  if (isCompoundGroup(g)) {
    const aligned = g.aligned ? "aligned" : "       ";
    const lr = g.axis.isLayoutRequired ? "LR " : " ";
    const setPoint = g.getLayoutSetPoint() ?? "null";
    lines.push(
      `${indent}${g.groupNumber} ${g.axis}   ${g.layout} ${aligned} ${setPoint} ${lr}${g.a.groupNumber} ${g.b.groupNumber}`,
    );
    appendLayoutResultLog(g.a, spc + 1, placement, lines);
    appendLayoutResultLog(g.b, spc + 1, placement, lines);
    return;
  }
  const pos = placement.position.get(g.groupNumber);
  const cell = pos != null ? `${pos.x},${pos.y}` : "?";
  lines.push(
    `${indent}${g.groupNumber} ${g.toString()} @${cell} l=${g.linkManager.linkCount}`,
  );
}

function formatLayoutResultLog(
  top: Group | undefined,
  placement: LayerPlacementResult,
): string {
  if (!top) return "";
  const lines: string[] = [];
  appendLayoutResultLog(top, 1, placement, lines);
  return lines.join("\n");
}

function childLabel(g: Group): string {
  return isLeafGroup(g) ? leafLabel(g) : `g${g.groupNumber}`;
}

function collectDirectionLayouts(
  top: Group | undefined,
  layouts: readonly Layout[],
): PlacementCompoundLayout[] {
  if (!top) return [];
  const wanted = new Set(layouts);
  const out: PlacementCompoundLayout[] = [];
  const done = new Set<number>();
  const walk = (g: Group): void => {
    if (!isCompoundGroup(g)) return;
    if (!done.has(g.groupNumber)) {
      done.add(g.groupNumber);
      if (g.layout != null && wanted.has(g.layout)) {
        out.push({
          groupNumber: g.groupNumber,
          layout: g.layout,
          layoutSetPoint: g.getLayoutSetPoint(),
          layoutRequired: g.axis.isLayoutRequired,
          position: "",
          a: g.a.groupNumber,
          b: g.b.groupNumber,
          aLabel: childLabel(g.a),
          bLabel: childLabel(g.b),
        });
      }
    }
    walk(g.a);
    walk(g.b);
  };
  walk(top);
  out.sort((a, b) => a.groupNumber - b.groupNumber);
  return out;
}

function isShrinkableHubLeaf(leaf: LeafGroup): boolean {
  if (!(leaf.connected instanceof ConnectedGroupLinkNode)) return false;
  if (leaf.connected.placeholder) return false;
  return !leaf.connected.getID().endsWith("-bareleaf");
}

function emptyGrid(
  contradictions: LayoutData["contradictions"],
  debug: PlacementDebug,
): LayoutData {
  return {
    grid: { contentCols: 1, contentRows: 1 },
    placements: [],
    contradictions: { ...contradictions },
    debug,
  };
}

/**
 * Convert an RHD {@link LayoutResult} into a position-only {@link LayoutData}.
 */
export function rhdToLayoutData(result: LayoutResult): LayoutData {
  const contradictions = { ...result.contradictions.getContradictions() };
  const groups = [...result.grouping.groups()];
  if (groups.length !== 1) {
    throw new LogicException(
      `rhdToLayoutData: expected one top group, got ${groups.length}`,
    );
  }
  const top = groups[0]!;
  const placed = result.placement;
  const unorderedH = result.unorderedH;
  const unorderedV = result.unorderedV;
  const leafGroups = collectAllLeaves(top);

  const orderedH = bucketsToLeafLayers(placed.hOrder, unorderedH);
  const orderedV = bucketsToLeafLayers(placed.vOrder, unorderedV);

  const debugLeaves: PlacementLeaf[] = leafGroups
    .map((leaf) => {
      const pos = placed.position.get(leaf.groupNumber) ?? { x: 0, y: 0 };
      return leafFromOrderedLayers(leaf, pos.x, pos.y);
    })
    .sort((a, b) => a.groupNumber - b.groupNumber);

  const byId = new Map<string, LeafBox>();
  for (const leaf of leafGroups) {
    if (
      leaf.connected instanceof ConnectedGroupLinkNode &&
      leaf.connected.placeholder
    ) {
      continue;
    }
    const container = leaf.container;
    if (!isConnectedRectangular(container)) continue;

    const pos = placed.position.get(leaf.groupNumber) ?? { x: 0, y: 0 };
    const col = pos.x;
    const row = pos.y;
    const id = container.getID();
    const existing = byId.get(id);
    if (existing) {
      if (!existing.cols.includes(col)) existing.cols.push(col);
      if (!existing.rows.includes(row)) existing.rows.push(row);
      existing.shrinkToCell = false;
      continue;
    }
    byId.set(id, {
      id,
      cols: [col],
      rows: [row],
      shrinkToCell: isShrinkableHubLeaf(leaf),
    });
  }

  const debug: PlacementDebug = {
    unit: "layer",
    leaves: debugLeaves,
    orderedHorizontalLayers: toPlacementLayers(orderedH),
    orderedVerticalLayers: toPlacementLayers(orderedV),
    unorderedHorizontalLayers: toPlacementLayers(unorderedH),
    unorderedVerticalLayers: toPlacementLayers(unorderedV),
    layoutResultLog: formatLayoutResultLog(top, placed),
    leftRightLayouts: collectDirectionLayouts(top, [Layout.LEFT, Layout.RIGHT]),
    upDownLayouts: collectDirectionLayouts(top, [Layout.UP, Layout.DOWN]),
    layerDecisions: placed.decisions,
  };

  const boxes = [...byId.values()];
  if (boxes.length === 0) {
    return emptyGrid(contradictions, debug);
  }

  let maxX = 0;
  let maxY = 0;
  for (const pos of placed.position.values()) {
    if (pos.x > maxX) maxX = pos.x;
    if (pos.y > maxY) maxY = pos.y;
  }
  const contentCols = Math.max(1, maxX + 1);
  const contentRows = Math.max(1, maxY + 1);
  const placements: LayoutPlacement[] = [];

  for (const box of boxes) {
    const cols = box.cols.slice().sort((a, b) => a - b);
    const rows = box.rows.slice().sort((a, b) => a - b);
    const col = cols[0]! + 1;
    const colEnd = cols[cols.length - 1]! + 1;
    const row = rows[0]! + 1;
    const rowEnd = rows[rows.length - 1]! + 1;

    if (box.shrinkToCell && (colEnd > col || rowEnd > row)) {
      placements.push({
        id: box.id,
        col: Math.floor((col + colEnd) / 2),
        row: Math.floor((row + rowEnd) / 2),
      });
      continue;
    }

    placements.push({
      id: box.id,
      col,
      row,
      ...(colEnd > col ? { colEnd } : {}),
      ...(rowEnd > row ? { rowEnd } : {}),
    });
  }

  placements.sort((a, b) => a.id.localeCompare(b.id));

  return {
    grid: { contentCols, contentRows },
    placements,
    contradictions,
    debug,
  };
}
