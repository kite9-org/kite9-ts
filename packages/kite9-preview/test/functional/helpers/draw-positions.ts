/**
 * Browser-side RHD positions PNG (Java TestingEngine.drawPositions).
 */

import {
  isCompoundGroup,
  isLeafGroup,
  PositionRoutingInfo,
  type Group,
  type GroupResult,
  type PositionRoutableHandler2D,
} from "@kite9/layout";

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

      let id = `g${group.groupNumber}`;
      const connected = group.connected;
      if (connected != null) {
        id += `(${connected.getID()})`;
      }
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
