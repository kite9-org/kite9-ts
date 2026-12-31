/**
 * Browser-side positions PNG from ordered-layer leaf cells
 * ({@link PlacementDebug} on {@link LayoutData.debug}).
 */

import type { PlacementDebug, PlacementLeaf } from "@kite9/model";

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

/** One palette colour per container (shared by all of its leaves). */
function colourByContainer(
  leaves: PlacementLeaf[],
  palette: string[],
): Map<number, string> {
  const containerColour = new Map<string, string>();
  let next = 0;
  const out = new Map<number, string>();
  for (const leaf of leaves) {
    const key = leaf.containerId ?? leaf.connectedId ?? `g${leaf.groupNumber}`;
    let colour = containerColour.get(key);
    if (!colour) {
      colour = palette[next % palette.length]!;
      containerColour.set(key, colour);
      next++;
    }
    out.set(leaf.groupNumber, colour);
  }
  return out;
}

/**
 * Ordered-layer leaf cells → PNG base64 (no data: prefix).
 * Cell coords are 0-based layer indices (`unit: "layer"`).
 */
export function drawPositionsPng(debug: PlacementDebug): string {
  const leaves = debug.leaves;
  const cols = Math.max(
    1,
    debug.orderedHorizontalLayers.length,
    ...leaves.map((l) => l.maxX),
  );
  const rows = Math.max(
    1,
    debug.orderedVerticalLayers.length,
    ...leaves.map((l) => l.maxY),
  );

  const pad = 40;
  const cell = 80;
  const canvas = document.createElement("canvas");
  canvas.width = cols * cell + pad * 2;
  canvas.height = rows * cell + pad * 2;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("drawPositionsPng: no 2d context");

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Light grid
  ctx.strokeStyle = "#e8e8e8";
  ctx.lineWidth = 1;
  for (let c = 0; c <= cols; c++) {
    const x = pad + c * cell;
    ctx.beginPath();
    ctx.moveTo(x, pad);
    ctx.lineTo(x, pad + rows * cell);
    ctx.stroke();
  }
  for (let r = 0; r <= rows; r++) {
    const y = pad + r * cell;
    ctx.beginPath();
    ctx.moveTo(pad, y);
    ctx.lineTo(pad + cols * cell, y);
    ctx.stroke();
  }

  const palette = [
    "#008000",
    "#ff0000",
    "#0000ff",
    "#a9a9a9",
    "#c06000",
    "#800080",
    "#008080",
    "#808000",
  ];
  const colours = colourByContainer(leaves, palette);
  for (const leaf of leaves) {
    const x = pad + leaf.minX * cell + 4;
    const y = pad + leaf.minY * cell + 4;
    const w = Math.max(8, leaf.width * cell - 8);
    const h = Math.max(8, leaf.height * cell - 8);
    const stroke = colours.get(leaf.groupNumber) ?? palette[0]!;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.setLineDash([]);
    roundRect(ctx, x, y, w, h, 6);
    ctx.stroke();

    ctx.fillStyle = stroke;
    ctx.font = "11px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(
      leaf.label,
      pad + leaf.centerX * cell,
      pad + leaf.centerY * cell,
    );
  }

  return canvasToPngBase64(canvas);
}
