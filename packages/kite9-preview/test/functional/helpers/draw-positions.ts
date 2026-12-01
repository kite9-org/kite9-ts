/**
 * Browser-side RHD positions PNG / JSON (Java TestingEngine.drawPositions).
 */

import {
  isCompoundGroup,
  isLeafGroup,
  PositionRoutingInfo,
  type Group,
  type GroupResult,
  type LeafGroup,
  type PositionRoutableHandler2D,
} from "@kite9/layout";

/** One leaf’s unit-square placement — same data as the positions PNG. */
export type PositionLeaf = {
  /** Label drawn on the PNG (`g3(A-und)`). */
  label: string;
  groupNumber: number;
  /** Temporary hub id when present (`A-und`). */
  connectedId: string | null;
  /** Paint element id (`A`). */
  containerId: string | null;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
};

export type PositionsData = {
  /** Unit square is [0,1]×[0,1]; PNG uses scale 1000. */
  unit: "square";
  leaves: PositionLeaf[];
};

function canvasToPngBase64(canvas: HTMLCanvasElement): string {
  const dataUrl = canvas.toDataURL("image/png");
  return dataUrl.slice(dataUrl.indexOf(",") + 1);
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function leafLabel(group: LeafGroup): string {
  let id = `g${group.groupNumber}`;
  const connected = group.connected;
  if (connected != null) {
    id += `(${connected.getID()})`;
  }
  return id;
}

function leafFromPri(
  group: LeafGroup,
  pri: PositionRoutingInfo,
): PositionLeaf {
  const connected = group.connected;
  const container = group.container;
  return {
    label: leafLabel(group),
    groupNumber: group.groupNumber,
    connectedId: connected != null ? connected.getID() : null,
    containerId: container != null ? container.getID() : null,
    minX: pri.getMinX(),
    minY: pri.getMinY(),
    maxX: pri.getMaxX(),
    maxY: pri.getMaxY(),
    width: pri.getWidth(),
    height: pri.getHeight(),
    centerX: pri.centerX(),
    centerY: pri.centerY(),
  };
}

function walkLeaves(
  group: Group,
  rr: PositionRoutableHandler2D,
  out: PositionLeaf[],
  done: Set<Group>,
): void {
  if (isLeafGroup(group)) {
    if (done.has(group)) return;
    const pri = rr.getPlacedPosition(group);
    if (pri instanceof PositionRoutingInfo) {
      out.push(leafFromPri(group, pri));
    }
    done.add(group);
  } else if (isCompoundGroup(group)) {
    walkLeaves(group.a, rr, out, done);
    walkLeaves(group.b, rr, out, done);
  }
}

/** Collect unit-square leaf placements (same walk as the positions PNG). */
export function collectPositions(
  gr: GroupResult,
  rr: PositionRoutableHandler2D,
): PositionsData {
  const leaves: PositionLeaf[] = [];
  const top = gr.groups()[Symbol.iterator]().next().value as Group | undefined;
  if (top) walkLeaves(top, rr, leaves, new Set());
  leaves.sort((a, b) => a.groupNumber - b.groupNumber);
  return { unit: "square", leaves };
}

function drawGroup(
  group: Group,
  rr: PositionRoutableHandler2D,
  cols: string[],
  ctx: CanvasRenderingContext2D,
  size: number,
  done: Set<Group>,
): void {
  if (isLeafGroup(group)) {
    if (done.has(group)) return;
    const pri = rr.getPlacedPosition(group);
    if (pri instanceof PositionRoutingInfo) {
      ctx.strokeStyle = cols[Math.abs(group.hashCode()) % cols.length]!;
      ctx.lineWidth = 1;
      ctx.setLineDash([]);
      const x = pri.getMinX() * size;
      const y = pri.getMinY() * size;
      const w = pri.getWidth() * size;
      const h = pri.getHeight() * size;
      roundRect(ctx, x, y, w, h, 3);
      ctx.stroke();

      const id = leafLabel(group);
      ctx.fillStyle = ctx.strokeStyle;
      ctx.font = "12px sans-serif";
      ctx.fillText(id, pri.centerX() * size, pri.centerY() * size);
    }
    done.add(group);
  } else if (isCompoundGroup(group)) {
    drawGroup(group.a, rr, cols, ctx, size, done);
    drawGroup(group.b, rr, cols, ctx, size, done);
  }
}

/** Unit-square leaf placements → PNG base64 (no data: prefix). */
export function drawPositionsPng(
  gr: GroupResult,
  rr: PositionRoutableHandler2D,
): string {
  const size = 1000;
  const canvas = document.createElement("canvas");
  canvas.width = size + 60;
  canvas.height = size + 60;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("drawPositionsPng: no 2d context");

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const cols = ["#008000", "#ff0000", "#0000ff", "#a9a9a9"];
  const top = gr.groups()[Symbol.iterator]().next().value as Group | undefined;
  if (top) drawGroup(top, rr, cols, ctx, size, new Set());

  return canvasToPngBase64(canvas);
}
