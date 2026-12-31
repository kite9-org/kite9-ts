/** Draw the positions grid as SVG, toggle axis group overlays, and show group hover tips. */

type PlacementLeaf = {
  label: string;
  groupNumber: number;
  containerId?: string;
  connectedId?: string;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
};

type OverlayGroup = {
  number: number;
  axis: "UNDIRECTED" | "X_FIRST_MERGE" | "Y_FIRST_MERGE";
  depth: number;
  layout: string;
  priority: string;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
};

type PositionsPayload = {
  cols: number;
  rows: number;
  leaves: PlacementLeaf[];
  groups: OverlayGroup[];
};

const PAD = 40;
const CELL = 80;
const PALETTE = [
  "#008000",
  "#ff0000",
  "#0000ff",
  "#a9a9a9",
  "#c06000",
  "#800080",
  "#008080",
  "#808000",
];

const AXIS_STYLE: Record<
  OverlayGroup["axis"],
  { stroke: string; text: string; extraInset: number; stackShift: number }
> = {
  X_FIRST_MERGE: {
    stroke: "#7dd3fc",
    text: "#0369a1",
    extraInset: 0,
    stackShift: -16,
  },
  Y_FIRST_MERGE: {
    stroke: "#fca5a5",
    text: "#b91c1c",
    extraInset: 3,
    stackShift: 0,
  },
  UNDIRECTED: {
    stroke: "#111111",
    text: "#111111",
    extraInset: 6,
    stackShift: 16,
  },
};

const dataEl = document.getElementById("positions-data");
const mount = document.getElementById("positions-svg");
if (!dataEl || !mount) {
  throw new Error("positions-svg: missing #positions-data / #positions-svg");
}

const payload = JSON.parse(dataEl.textContent ?? "{}") as PositionsPayload;
const visible = new Set<OverlayGroup["axis"]>();
const tip = document.createElement("div");
tip.className = "group-tip";
tip.hidden = true;
document.body.append(tip);

function hideTip(): void {
  tip.hidden = true;
}

function showTip(groupNumber: string, clientX: number, clientY: number): void {
  tip.hidden = false;
  tip.textContent = groupNumber;
  const pad = 12;
  const x = Math.min(clientX + pad, window.innerWidth - tip.offsetWidth - 8);
  const y = Math.min(clientY + pad, window.innerHeight - tip.offsetHeight - 8);
  tip.style.left = `${Math.max(8, x)}px`;
  tip.style.top = `${Math.max(8, y)}px`;
}

function groupUnderPointer(target: EventTarget | null): string | null {
  if (!(target instanceof Element) || !mount.contains(target)) return null;
  return target.closest("[data-group]")?.getAttribute("data-group") ?? null;
}

mount.addEventListener("mousemove", (ev) => {
  const groupNumber = groupUnderPointer(ev.target);
  if (groupNumber == null) {
    hideTip();
    return;
  }
  showTip(groupNumber, ev.clientX, ev.clientY);
});
mount.addEventListener("mouseleave", hideTip);

function colourByContainer(leaves: PlacementLeaf[]): Map<number, string> {
  const containerColour = new Map<string, string>();
  let next = 0;
  const out = new Map<number, string>();
  for (const leaf of leaves) {
    const key = leaf.containerId ?? leaf.connectedId ?? `g${leaf.groupNumber}`;
    let colour = containerColour.get(key);
    if (!colour) {
      colour = PALETTE[next % PALETTE.length]!;
      containerColour.set(key, colour);
      next++;
    }
    out.set(leaf.groupNumber, colour);
  }
  return out;
}

function svgEl<K extends keyof SVGElementTagNameMap>(
  name: K,
  attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

function insetFor(
  depth: number,
  extraInset: number,
  w: number,
  h: number,
): number {
  const wanted = 5 + depth * 6 + extraInset;
  const maxInset = Math.max(2, Math.min(w, h) / 2 - 8);
  return Math.min(wanted, maxInset);
}

function render(): void {
  const cols = Math.max(1, payload.cols);
  const rows = Math.max(1, payload.rows);
  const width = cols * CELL + PAD * 2;
  const height = rows * CELL + PAD * 2;
  const svg = svgEl("svg", {
    viewBox: `0 0 ${width} ${height}`,
    width,
    height,
    role: "img",
    "aria-label": "Positions",
  });

  svg.append(
    svgEl("rect", { x: 0, y: 0, width, height, fill: "#ffffff" }),
  );

  for (let c = 0; c <= cols; c++) {
    const x = PAD + c * CELL;
    svg.append(
      svgEl("line", {
        x1: x,
        y1: PAD,
        x2: x,
        y2: PAD + rows * CELL,
        stroke: "#e8e8e8",
        "stroke-width": 1,
      }),
    );
  }
  for (let r = 0; r <= rows; r++) {
    const y = PAD + r * CELL;
    svg.append(
      svgEl("line", {
        x1: PAD,
        y1: y,
        x2: PAD + cols * CELL,
        y2: y,
        stroke: "#e8e8e8",
        "stroke-width": 1,
      }),
    );
  }

  const colours = colourByContainer(payload.leaves);
  for (const leaf of payload.leaves) {
    const x = PAD + leaf.minX * CELL + 4;
    const y = PAD + leaf.minY * CELL + 4;
    const w = Math.max(8, leaf.width * CELL - 8);
    const h = Math.max(8, leaf.height * CELL - 8);
    const stroke = colours.get(leaf.groupNumber) ?? PALETTE[0]!;
    const leafGroup = svgEl("g", {
      "data-group": leaf.groupNumber,
      class: "hover-group",
    });
    leafGroup.append(
      svgEl("rect", {
        x,
        y,
        width: w,
        height: h,
        rx: 6,
        ry: 6,
        fill: "transparent",
        stroke,
        "stroke-width": 2,
      }),
    );
    const label = svgEl("text", {
      x: PAD + leaf.centerX * CELL,
      y: PAD + leaf.centerY * CELL,
      fill: stroke,
      "font-size": 11,
      "font-family": "sans-serif",
      "text-anchor": "middle",
      "dominant-baseline": "middle",
    });
    label.textContent = leaf.label;
    leafGroup.append(label);
    svg.append(leafGroup);
  }

  const groups = payload.groups
    .filter((g) => visible.has(g.axis))
    .sort((a, b) => a.depth - b.depth || a.number - b.number);
  const stacked = visible.size > 1;
  for (const group of groups) {
    const style = AXIS_STYLE[group.axis];
    const outerX = PAD + group.minX * CELL;
    const outerY = PAD + group.minY * CELL;
    const outerW = (group.maxX - group.minX) * CELL;
    const outerH = (group.maxY - group.minY) * CELL;
    const inset = insetFor(group.depth, style.extraInset, outerW, outerH);
    const x = outerX + inset;
    const y = outerY + inset;
    const w = Math.max(10, outerW - inset * 2);
    const h = Math.max(10, outerH - inset * 2);
    const groupEl = svgEl("g", {
      "data-group": group.number,
      class: "hover-group",
    });
    groupEl.append(
      svgEl("rect", {
        x,
        y,
        width: w,
        height: h,
        rx: 10,
        ry: 10,
        fill: "transparent",
        stroke: style.stroke,
        "stroke-width": 2,
      }),
    );
    const midX = x + w / 2 + (stacked ? style.stackShift : 0);
    const num = svgEl("text", {
      x: midX,
      y: y + 12,
      fill: style.text,
      "font-size": 11,
      "font-family": "sans-serif",
      "font-weight": 700,
      "text-anchor": "middle",
    });
    num.textContent = String(group.number);
    groupEl.append(num);
    const caption = [group.layout, group.priority]
      .filter((part) => part.length > 0)
      .join(" ");
    if (caption) {
      const foot = svgEl("text", {
        x: midX,
        y: y + h - 6,
        fill: style.text,
        "font-size": 10,
        "font-family": "sans-serif",
        "text-anchor": "middle",
      });
      foot.textContent = caption;
      groupEl.append(foot);
    }
    svg.append(groupEl);
  }

  mount.replaceChildren(svg);
}

for (const btn of document.querySelectorAll<HTMLButtonElement>(
  "[data-axis-toggle]",
)) {
  btn.addEventListener("click", () => {
    const axis = btn.dataset.axisToggle as OverlayGroup["axis"] | undefined;
    if (!axis) return;
    if (visible.has(axis)) visible.delete(axis);
    else visible.add(axis);
    btn.setAttribute("aria-pressed", visible.has(axis) ? "true" : "false");
    hideTip();
    render();
  });
}

render();
