/** Server-side HTML for the functional results Vite middleware. */

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  MERGE_PRIORITY_BASE_NAMES,
  mergePriorityLabel,
} from "../../kite9-layout/src/planarization/rhd/grouping/directed/priorities.js";
import type {
  PlacementConstraintAttempt,
  PlacementContainerBox,
  PlacementDebug,
  PlacementDecisionLeafPos,
  PlacementLayer,
  PlacementLayerDecision,
  PlacementLeaf,
  PlacementScoreMatrix,
  PlacementSiblingOverlap,
} from "@kite9/model";
import { overlayGroupsFromLog } from "./group-tree.js";
import { prettyDiagramHtml } from "./pretty-html.js";

export { prettyDiagramHtml } from "./pretty-html.js";
export {
  MERGE_PRIORITY_BASE_NAMES,
  mergePriorityLabel,
} from "../../kite9-layout/src/planarization/rhd/grouping/directed/priorities.js";

/** Positions JSON may predate some fields — treat as partial {@link PlacementDebug}. */
type PositionsData = Partial<PlacementDebug>;

const resultsDir = path.dirname(fileURLToPath(import.meta.url));

function loadTemplate(name: string): string {
  return readFileSync(path.join(resultsDir, name), "utf8");
}

export function escapeHtml(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** Vite `/@fs` URL so middleware-served HTML can load assets outside the Vite root. */
function resultsAssetUrl(name: string): string {
  return `/@fs${path.join(resultsDir, name)}`;
}

export function renderResultsIndex(rows: unknown[]): string {
  const dataJson = JSON.stringify(rows).replaceAll("</", "<\\/");
  return loadTemplate("index.html")
    .replace("__RESULTS_DATA__", dataJson)
    .replace("__RESULTS_CSS__", resultsAssetUrl("index.css"))
    .replace("__RESULTS_CLIENT__", resultsAssetUrl("index.ts"));
}

export function renderSourceView(
  kind: string,
  suite: string,
  name: string,
  fragment: string,
): string {
  const pretty = escapeHtml(prettyDiagramHtml(fragment));
  const viewUrl = `/outputs/${kind}/${suite}/${name}/${name}.html`;
  return loadTemplate("source.html")
    .replaceAll("__NAME__", escapeHtml(name))
    .replaceAll("__SUITE__", escapeHtml(suite))
    .replaceAll("__KIND__", escapeHtml(kind))
    .replaceAll("__VIEW_URL__", escapeHtml(viewUrl))
    .replace("__PRETTY__", pretty);
}

export function renderSourceText(fragment: string): string {
  return prettyDiagramHtml(fragment);
}

/** Pastel swatches for distinct overlap clusters (CSS class `overlap-N`). */
const OVERLAP_PALETTE_SIZE = 8;

function fmt(n: number): string {
  return Number.isFinite(n) ? n.toFixed(4).replace(/\.?0+$/, "") : "—";
}

function rectsOverlap(a: PlacementLeaf, b: PlacementLeaf): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;
}

/**
 * Connected components of the leaf-overlap graph.
 * Returns a colour index (0..OVERLAP_PALETTE_SIZE-1) per leaf, or -1 if not in any overlap.
 */
function assignOverlapColours(leaves: PlacementLeaf[]): number[] {
  const n = leaves.length;
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (i: number): number => {
    let p = i;
    while (parent[p] !== p) p = parent[p]!;
    let cur = i;
    while (parent[cur] !== p) {
      const next = parent[cur]!;
      parent[cur] = p;
      cur = next;
    }
    return p;
  };
  const union = (a: number, b: number): void => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (rectsOverlap(leaves[i]!, leaves[j]!)) union(i, j);
    }
  }

  const sizes = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const r = find(i);
    sizes.set(r, (sizes.get(r) ?? 0) + 1);
  }

  const rootToColour = new Map<number, number>();
  let nextColour = 0;
  const colours = new Array<number>(n).fill(-1);
  for (let i = 0; i < n; i++) {
    const r = find(i);
    if ((sizes.get(r) ?? 0) < 2) continue;
    let colour = rootToColour.get(r);
    if (colour === undefined) {
      colour = nextColour % OVERLAP_PALETTE_SIZE;
      rootToColour.set(r, colour);
      nextColour++;
    }
    colours[i] = colour;
  }
  return colours;
}

/** HTML table of ordered-layer leaf cells. */
export function renderPositionsLeavesTable(data: PositionsData): {
  summary: string;
  table: string;
} {
  const leaves = data.leaves ?? [];
  const colours = assignOverlapColours(leaves);
  const overlapClusters = new Set(colours.filter((c) => c >= 0)).size;
  const body = leaves
    .map((l, i) => {
      const colour = colours[i]!;
      const rowClass = colour >= 0 ? ` class="overlap-${colour}"` : "";
      return `<tr${rowClass}>
          <td class="id">${escapeHtml(l.label)}</td>
          <td class="muted">${escapeHtml(l.containerId ?? "—")}</td>
          <td class="num">${escapeHtml(fmt(l.minX))}</td>
          <td class="num">${escapeHtml(fmt(l.minY))}</td>
          <td class="num">${escapeHtml(fmt(l.maxX))}</td>
          <td class="num">${escapeHtml(fmt(l.maxY))}</td>
          <td class="num">${escapeHtml(fmt(l.width))}</td>
          <td class="num">${escapeHtml(fmt(l.height))}</td>
        </tr>`;
    })
    .join("\n");
  const table = `<table class="leaves-table">
      <thead>
        <tr>
          <th>Label</th>
          <th>Container</th>
          <th>minX</th>
          <th>minY</th>
          <th>maxX</th>
          <th>maxY</th>
          <th>w</th>
          <th>h</th>
        </tr>
      </thead>
      <tbody>
        ${body || `<tr><td colspan="8" class="muted">No leaves</td></tr>`}
      </tbody>
    </table>`;
  const overlapNote =
    overlapClusters === 0
      ? " · no overlaps"
      : ` · ${overlapClusters} overlap region${overlapClusters === 1 ? "" : "s"}`;
  return {
    summary: `${leaves.length} leaf group${leaves.length === 1 ? "" : "s"} · ordered-layer cells${overlapNote}`,
    table,
  };
}

function renderPositionsLayersTable(
  layers: PlacementLayer[] | undefined,
  axisLabel: string,
  sourceNote: string,
): { summary: string; table: string } {
  const rows = layers ?? [];
  const body = rows
    .map(
      (layer) => `<tr>
          <td class="num">${escapeHtml(String(layer.index))}</td>
          <td class="labels">${escapeHtml(layer.labels.join(", ") || "—")}</td>
        </tr>`,
    )
    .join("\n");
  const table = `<table class="layers-table">
      <thead>
        <tr>
          <th>#</th>
          <th>Leaves</th>
        </tr>
      </thead>
      <tbody>
        ${body || `<tr><td colspan="2" class="muted">No layers</td></tr>`}
      </tbody>
    </table>`;
  return {
    summary: `${rows.length} ${axisLabel} layer${rows.length === 1 ? "" : "s"} ${sourceNote}`,
    table,
  };
}

function formatDecisionOptions(
  options: PlacementLayerDecision["options"] | undefined,
): string {
  if (options == null || options.length === 0) return "—";
  return options
    .map((o) =>
      o.skipped
        ? `${o.layout} (skip)`
        : `${o.layout} (${o.exitScore ?? o.score})`,
    )
    .join(", ");
}

function formatSkipReason(r: PlacementLayerDecision): string {
  if (r.layoutSkipReason === "worse-container-overlap") {
    return "skipped: worse container overlap";
  }
  if (r.layoutSkipReason === "no-leaf-overlap" || r.leafOverlap === 0) {
    return "skipped: no leaf overlap";
  }
  return "skipped: constraints not applied";
}

function formatEvaluation(r: PlacementLayerDecision): string {
  const opts = formatDecisionOptions(r.options);
  if (r.layoutSkipped) {
    return stackedLines([opts, formatSkipReason(r)]);
  }
  if (r.rankStart != null && r.rankEnd != null) {
    return stackedLines([opts, `[${r.rankStart}..${r.rankEnd})`]);
  }
  return escapeHtml(opts);
}

function formatYesNo(value: boolean | undefined): string {
  if (value == null) return "—";
  return value ? "yes" : "no";
}

function containerCheckActive(r: PlacementLayerDecision): boolean {
  return (
    r.containerRepair === true ||
    r.layoutPurpose === "CONTAINER_BOUNDS" ||
    r.layoutPurpose === "CONTAINER_ORDERING"
  );
}

function overlapsAfter(r: PlacementLayerDecision): PlacementSiblingOverlap[] {
  if (r.siblingOverlapsAfter != null) return r.siblingOverlapsAfter;
  if (r.siblingOverlap && (r.siblingOverlapIds?.length ?? 0) >= 2) {
    const ids = r.siblingOverlapIds ?? [];
    return [{ a: ids[0]!, b: ids[1]!, parentId: null }];
  }
  return [];
}

/**
 * Red when the container check blocked apply, or a repair left overlap.
 * Otherwise green.
 */
function containerCheckTone(
  r: PlacementLayerDecision,
): "ok" | "violated" | null {
  if (!containerCheckActive(r)) return null;
  if (r.containerRepair) {
    return r.repairOutcome === "overlap remains" ? "violated" : "ok";
  }
  if (r.layoutSkipReason === "worse-container-overlap") return "violated";
  return "ok";
}

function stackedLines(lines: readonly string[]): string {
  return lines.map((line) => `<div>${escapeHtml(line)}</div>`).join("");
}

function overlapChipSide(
  id: string,
  sideA: ReadonlySet<string>,
  sideB: ReadonlySet<string>,
): "a" | "b" | "other" {
  const inA = sideA.has(id);
  const inB = sideB.has(id);
  if (inA && !inB) return "a";
  if (inB && !inA) return "b";
  if (inA && inB) return "a";
  return "other";
}

function renderOverlapChip(
  id: string,
  sideA: ReadonlySet<string>,
  sideB: ReadonlySet<string>,
): string {
  const side = overlapChipSide(id, sideA, sideB);
  const shared = sideA.has(id) && sideB.has(id) ? ` class="shared"` : "";
  return `<table class="side-names side-${side}"><tbody><tr><td${shared}>${escapeHtml(id)}</td></tr></tbody></table>`;
}

function overlapContainerIds(
  pairs: readonly PlacementSiblingOverlap[],
): string[] {
  const ids = new Set<string>();
  for (const pair of pairs) {
    ids.add(pair.a);
    ids.add(pair.b);
  }
  return [...ids].sort();
}

function renderOverlapContainers(
  pairs: readonly PlacementSiblingOverlap[],
  sideA: ReadonlySet<string>,
  sideB: ReadonlySet<string>,
): string {
  const ids = overlapContainerIds(pairs);
  if (ids.length === 0) return `<div class="muted">none</div>`;
  return `<div class="overlap-ids">${ids
    .map((id) => renderOverlapChip(id, sideA, sideB))
    .join("")}</div>`;
}

function formatContainerCheck(r: PlacementLayerDecision): string {
  if (!containerCheckActive(r)) {
    return "—";
  }
  const sideA = new Set(r.sideA ?? []);
  const sideB = new Set(r.sideB ?? []);
  const parts: string[] = [];
  if (r.containerRepair) {
    parts.push(`<div>${escapeHtml(r.repairOutcome ?? "repair")}</div>`);
  }
  if (r.siblingOverlapsBefore != null || r.siblingOverlapsAfter != null) {
    parts.push(`<div class="overlap-phase muted">before</div>`);
    parts.push(
      renderOverlapContainers(r.siblingOverlapsBefore ?? [], sideA, sideB),
    );
    parts.push(`<div class="overlap-phase muted">after</div>`);
    parts.push(renderOverlapContainers(overlapsAfter(r), sideA, sideB));
  } else if (r.siblingOverlap) {
    parts.push(`<div class="overlap-phase muted">after</div>`);
    parts.push(renderOverlapContainers(overlapsAfter(r), sideA, sideB));
  } else if (r.siblingOverlap === false) {
    parts.push(`<div class="muted">no overlap</div>`);
  }
  return parts.length > 0 ? parts.join("") : "—";
}

function formatGroupCell(r: PlacementLayerDecision): string {
  const raw = r.mergePlane != null && r.mergePlane.length > 0 ? r.mergePlane : "—";
  const plane = raw.replace(/_MERGE$/, "");
  return `<div class="group-id">${escapeHtml(String(r.groupNumber))}</div>
          <div class="muted">${escapeHtml(plane)}</div>`;
}

function formatInducesCycle(r: PlacementLayerDecision): string {
  if (r.layoutPurpose === "LAYERS") return "—";
  if (r.inducesCycle == null) return "—";
  if (!r.inducesCycle) return "no";
  const prefix = r.axis === "V" ? "V" : "H";
  const cycles = (r.cycleLayers ?? [])
    .map((ids) => ids.map((id) => `${prefix}${id}`).join("→"))
    .filter((s) => s.length > 0);
  return stackedLines(cycles.length > 0 ? ["yes", ...cycles] : ["yes"]);
}

function constraintAttemptsFor(
  r: PlacementLayerDecision,
  axis: "H" | "V",
): PlacementConstraintAttempt[] | null {
  if (r.axis !== axis) return null;
  if (r.constraintAttempts != null) return r.constraintAttempts;
  if (r.addedConstraints == null) return null;
  return r.addedConstraints.map(([from, to]) => ({
    from,
    to,
    applied: true,
  }));
}

function renderConstraintAttempts(
  attempts: PlacementConstraintAttempt[],
  axis: "H" | "V",
): string {
  if (attempts.length === 0) return `<span class="muted">—</span>`;
  const chips = attempts
    .map((attempt) => {
      const label = `${axis}${attempt.from}→${axis}${attempt.to}`;
      const state = attempt.applied ? "applied" : "failed";
      const title = attempt.applied
        ? "Added"
        : "Not added — would cycle";
      return `<span class="constraint ${state}" title="${title}">${escapeHtml(label)}</span>`;
    })
    .join("");
  return `<div class="constraints">${chips}</div>`;
}

function renderAxisCell(
  r: PlacementLayerDecision,
  axis: "H" | "V",
  matrix: PlacementScoreMatrix | null | undefined,
): string {
  const attempts = constraintAttemptsFor(r, axis);
  const matrixHtml = renderScoreMatrix(matrix);
  const hasMatrix = matrix != null && matrix.rows.length > 0;
  if (attempts == null && !hasMatrix) return `<span class="muted">—</span>`;
  const constraintHtml =
    attempts == null ? "" : renderConstraintAttempts(attempts, axis);
  return `${constraintHtml}${hasMatrix ? matrixHtml : ""}`;
}

function matrixKeyHeader(key: string): string {
  if (key === "above") return "A";
  if (key === "below") return "B";
  if (key === "left") return "L";
  if (key === "right") return "R";
  return key;
}

function renderScoreMatrix(matrix: PlacementScoreMatrix | null | undefined): string {
  if (matrix == null || matrix.rows.length === 0) {
    return `<span class="muted">—</span>`;
  }
  const head = matrix.keys
    .map((k) => `<th>${escapeHtml(matrixKeyHeader(k))}</th>`)
    .join("");
  const body = matrix.rows
    .map((row) => {
      const sideClass =
        row.side === "a" ? " side-a" : row.side === "b" ? " side-b" : "";
      const linkCells = row.links
        .map((n, j) => {
          if (matrix.keys[j] === row.key) {
            return `<td class="num diag">—</td>`;
          }
          return `<td class="num">${n === 0 ? "" : escapeHtml(String(n))}</td>`;
        })
        .join("");
      return `<tr class="${sideClass.trim()}">
          <td class="pos">${escapeHtml(row.label)}</td>
          <td class="contents">${escapeHtml(row.contents)}</td>
          ${linkCells}
        </tr>`;
    })
    .join("\n");
  return `<table class="score-matrix">
      <thead>
        <tr>
          <th>Pos</th>
          <th>Contents</th>
          ${head}
        </tr>
      </thead>
      <tbody>
        ${body}
      </tbody>
    </table>`;
}

/**
 * Tiny A/B order diagram for the chosen polarity.
 * down/right → A then B; up/left → B then A. Vertical = stacked; horizontal = side-by-side.
 */
function renderChosenOrderGraphic(chosen: string): string {
  const a = `<td class="ord-a">A</td>`;
  const b = `<td class="ord-b">B</td>`;
  switch (chosen) {
    case "down":
      return `<table class="chosen-order" title="A above B"><tr>${a}</tr><tr>${b}</tr></table>`;
    case "up":
      return `<table class="chosen-order" title="B above A"><tr>${b}</tr><tr>${a}</tr></table>`;
    case "right":
      return `<table class="chosen-order" title="A left of B"><tr>${a}${b}</tr></table>`;
    case "left":
      return `<table class="chosen-order" title="B left of A"><tr>${b}${a}</tr></table>`;
    default:
      return "";
  }
}

/** Container id in large letters, leaf number underneath, inside the side box. */
function renderSideLeaves(
  labels: string[] | undefined,
  side: "a" | "b",
  shared: Set<string>,
  leavesByLabel: Map<string, PlacementLeaf>,
): string {
  const list = labels ?? [];
  if (list.length === 0) {
    return `<span class="muted">—</span>`;
  }
  const groups: { container: string; leaves: { label: string; number: string }[] }[] =
    [];
  for (const label of list) {
    const leaf = leavesByLabel.get(label);
    const container = leaf?.containerId ?? label;
    const number = leaf != null ? String(leaf.groupNumber) : "";
    const last = groups[groups.length - 1];
    if (last != null && last.container === container) {
      last.leaves.push({ label, number });
    } else {
      groups.push({ container, leaves: [{ label, number }] });
    }
  }
  const chips = groups
    .map((group) => {
      const numbers = group.leaves
        .filter((leaf) => leaf.number.length > 0)
        .map((leaf) => {
          const cls = shared.has(leaf.label) ? ` class="shared"` : "";
          return `<span${cls} title="${escapeHtml(leaf.label)}">${escapeHtml(leaf.number)}</span>`;
        })
        .join("");
      const numberHtml =
        numbers.length > 0
          ? `<div class="side-leaf-numbers">${numbers}</div>`
          : "";
      const title = group.leaves.map((leaf) => leaf.label).join(", ");
      return `<div class="side-leaf side-${side}" title="${escapeHtml(title)}">
          <div class="side-leaf-container">${escapeHtml(group.container)}</div>
          ${numberHtml}
        </div>`;
    })
    .join("");
  return `<div class="side-leaves">${chips}</div>`;
}

/** Nested one-column name list; `side` is `"a"` (green) or `"b"` (red). */
function renderSideNamesTable(
  names: string[] | undefined,
  side: "a" | "b",
  shared: Set<string>,
): string {
  const list = names ?? [];
  if (list.length === 0) {
    return `<span class="muted">—</span>`;
  }
  const rows = list
    .map((n) => {
      const cls = shared.has(n) ? ` class="shared"` : "";
      return `<tr><td${cls}>${escapeHtml(n)}</td></tr>`;
    })
    .join("\n");
  return `<table class="side-names side-${side}">
      <tbody>
        ${rows}
      </tbody>
    </table>`;
}

const DECISION_LEAF_PX = 10;
const DECISION_LEAF_GAP = 1;
const DECISION_CELL_PAD = 1;
const DECISION_PALETTE = [
  "#008000",
  "#ff0000",
  "#0000ff",
  "#a9a9a9",
  "#c06000",
  "#800080",
  "#008080",
  "#808000",
];

function formatOverlaps(r: PlacementLayerDecision): string {
  const col = r.columnOverlap == null ? "—" : String(r.columnOverlap);
  return `${r.leafOverlap} / ${col}`;
}

function leafColours(leaves: readonly PlacementLeaf[]): Map<number, string> {
  const containerColour = new Map<string, string>();
  let next = 0;
  const out = new Map<number, string>();
  for (const leaf of leaves) {
    const key = leaf.containerId ?? leaf.connectedId ?? `g${leaf.groupNumber}`;
    let colour = containerColour.get(key);
    if (colour == null) {
      colour = DECISION_PALETTE[next % DECISION_PALETTE.length]!;
      containerColour.set(key, colour);
      next += 1;
    }
    out.set(leaf.groupNumber, colour);
  }
  return out;
}

function leafTitles(leaves: readonly PlacementLeaf[]): Map<number, string> {
  return new Map(leaves.map((leaf) => [leaf.groupNumber, leaf.label]));
}

/** Tiny rank grid of leaf positions after one decision. Each leaf is 10×10. */
function renderDecisionPositions(
  positions: readonly PlacementDecisionLeafPos[] | undefined,
  colours: Map<number, string>,
  titles: Map<number, string>,
): string {
  if (positions == null || positions.length === 0) {
    return `<span class="muted">—</span>`;
  }
  const byCell = new Map<string, PlacementDecisionLeafPos[]>();
  let maxX = 0;
  let maxY = 0;
  let densest = 1;
  for (const pos of positions) {
    if (pos.x > maxX) maxX = pos.x;
    if (pos.y > maxY) maxY = pos.y;
    const key = `${pos.x},${pos.y}`;
    const bucket = byCell.get(key) ?? [];
    bucket.push(pos);
    byCell.set(key, bucket);
    if (bucket.length > densest) densest = bucket.length;
  }
  const slotCols = Math.max(1, Math.ceil(Math.sqrt(densest)));
  const slotRows = Math.max(1, Math.ceil(densest / slotCols));
  const cellW =
    slotCols * DECISION_LEAF_PX +
    (slotCols - 1) * DECISION_LEAF_GAP +
    DECISION_CELL_PAD * 2;
  const cellH =
    slotRows * DECISION_LEAF_PX +
    (slotRows - 1) * DECISION_LEAF_GAP +
    DECISION_CELL_PAD * 2;
  const cols = maxX + 1;
  const rows = maxY + 1;
  const width = cols * cellW;
  const height = rows * cellH;
  const parts: string[] = [
    `<svg class="decision-grid" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="Leaf positions">`,
    `<rect x="0" y="0" width="${width}" height="${height}" fill="#ffffff"/>`,
  ];
  for (let c = 0; c <= cols; c++) {
    const x = c * cellW;
    parts.push(
      `<line x1="${x}" y1="0" x2="${x}" y2="${height}" stroke="#e2e8f0" stroke-width="1"/>`,
    );
  }
  for (let r = 0; r <= rows; r++) {
    const y = r * cellH;
    parts.push(
      `<line x1="0" y1="${y}" x2="${width}" y2="${y}" stroke="#e2e8f0" stroke-width="1"/>`,
    );
  }
  for (const bucket of byCell.values()) {
    bucket.sort((a, b) => a.groupNumber - b.groupNumber);
    bucket.forEach((pos, i) => {
      const slotCol = i % slotCols;
      const slotRow = Math.floor(i / slotCols);
      const x =
        pos.x * cellW +
        DECISION_CELL_PAD +
        slotCol * (DECISION_LEAF_PX + DECISION_LEAF_GAP);
      const y =
        pos.y * cellH +
        DECISION_CELL_PAD +
        slotRow * (DECISION_LEAF_PX + DECISION_LEAF_GAP);
      const colour = colours.get(pos.groupNumber) ?? DECISION_PALETTE[0]!;
      const title = titles.get(pos.groupNumber) ?? `g${pos.groupNumber}`;
      parts.push(
        `<rect x="${x}" y="${y}" width="${DECISION_LEAF_PX}" height="${DECISION_LEAF_PX}" fill="#ffffff" stroke="${colour}" stroke-width="1"><title>${escapeHtml(title)} @ ${pos.x},${pos.y}</title></rect>`,
      );
      parts.push(
        `<text x="${x + DECISION_LEAF_PX / 2}" y="${y + DECISION_LEAF_PX / 2}" fill="${colour}" font-size="7" font-family="ui-monospace, monospace" text-anchor="middle" dominant-baseline="central">${pos.groupNumber}</text>`,
      );
    });
  }
  parts.push(`</svg>`);
  return parts.join("");
}

function renderLayerDecisionsTable(
  rows: PlacementLayerDecision[] | undefined,
  leaves: readonly PlacementLeaf[],
): { summary: string; table: string } {
  const list = rows ?? [];
  const colours = leafColours(leaves);
  const titles = leafTitles(leaves);
  const leavesByLabel = new Map(leaves.map((leaf) => [leaf.label, leaf]));
  const body = list
    .map((r) => {
      const skipped = !!r.layoutSkipped;
      const graphic = renderChosenOrderGraphic(r.chosen);
      const sideA = r.sideA ?? [];
      const sideB = r.sideB ?? [];
      const leavesA = r.leavesA ?? sideA;
      const leavesB = r.leavesB ?? sideB;
      const sharedLeaves = new Set(leavesA.filter((n) => leavesB.includes(n)));
      const checkTone = containerCheckTone(r);
      const checkClass =
        checkTone === "violated"
          ? " assumption-violated"
          : checkTone === "ok"
            ? " check-ok"
            : "";
      return `<tr>
          <td class="num">${escapeHtml(String(r.order))}</td>
          <td class="group-cell">${formatGroupCell(r)}</td>
          <td class="side-cell">${renderSideLeaves(leavesA, "a", sharedLeaves, leavesByLabel)}</td>
          <td class="side-cell">${renderSideLeaves(leavesB, "b", sharedLeaves, leavesByLabel)}</td>
          <td class="num" title="Leaf overlap / column overlap">${escapeHtml(formatOverlaps(r))}</td>
          <td class="chosen${skipped ? " noop" : ""}"><span class="chosen-label">${escapeHtml(r.chosen)}</span>${graphic}</td>
          <td class="num">${escapeHtml(formatYesNo(r.existingOrderCorrect))}</td>
          <td class="cycle${r.inducesCycle ? " assumption-violated" : ""}">${formatInducesCycle(r)}</td>
          <td class="cycle container-check${checkClass}">${formatContainerCheck(r)}</td>
          <td class="eval${skipped ? " skipped" : ""}">${formatEvaluation(r)}</td>
          <td class="decision-positions">${renderDecisionPositions(r.leafPositions, colours, titles)}</td>
          <td class="muted">${escapeHtml(r.layoutPurpose ?? "null")}</td>
          <td class="muted">${escapeHtml(mergePriorityLabel(r.mergePriority))}</td>
          <td class="matrix">${renderAxisCell(r, "H", r.hMatrix)}</td>
          <td class="matrix">${renderAxisCell(r, "V", r.vMatrix)}</td>
        </tr>`;
    })
    .join("\n");
  const table = `<table class="layers-table">
      <thead>
        <tr>
          <th>#</th>
          <th>Group</th>
          <th>A</th>
          <th>B</th>
          <th title="Leaf overlap / column overlap">Leaf / col</th>
          <th>Chosen</th>
          <th>Existing order correct</th>
          <th>Induces cycle</th>
          <th>Container check</th>
          <th>Evaluation</th>
          <th>Positions</th>
          <th>Purpose</th>
          <th>Merge priority</th>
          <th>H</th>
          <th>V</th>
        </tr>
      </thead>
      <tbody>
        ${body || `<tr><td colspan="15" class="muted">No layer decisions</td></tr>`}
      </tbody>
    </table>`;
  return {
    summary: `${list.length} decision${list.length === 1 ? "" : "s"} (purpose order, then queue)`,
    table,
  };
}

export function renderPositionsView(opts: {
  kind: string;
  suite: string;
  name: string;
  positions: PositionsData;
  /** Fallback when positions.json predates `layoutResultLog` (NGA lines from `-log.txt`). */
  layoutResultLogFallback?: string;
}): string {
  const { kind, suite, name, positions, layoutResultLogFallback } = opts;
  const viewUrl = `/outputs/${kind}/${suite}/${name}/${name}.html`;
  const positionsJsonUrl = `/outputs/${kind}/${suite}/${name}/${name}-positions.json`;
  const sourceUrl = `/source/${kind}/${suite}/${name}`;
  const leaves = positions.leaves ?? [];
  const cols = Math.max(
    1,
    positions.orderedHorizontalLayers?.length ?? 0,
    ...leaves.map((leaf) => leaf.maxX),
  );
  const rows = Math.max(
    1,
    positions.orderedVerticalLayers?.length ?? 0,
    ...leaves.map((leaf) => leaf.maxY),
  );
  const groupLog =
    positions.layoutResultLog || layoutResultLogFallback || "";
  const positionsData = JSON.stringify({
    cols,
    rows,
    leaves,
    groups: overlayGroupsFromLog(groupLog, leaves),
  }).replaceAll("</", "<\\/");
  const { summary, table } = renderPositionsLeavesTable(positions);
  const hLayers = renderPositionsLayersTable(
    positions.orderedHorizontalLayers,
    "ordered horizontal",
    "unordered sets sorted by compound LEFT/RIGHT",
  );
  const vLayers = renderPositionsLayersTable(
    positions.orderedVerticalLayers,
    "ordered vertical",
    "unordered sets sorted by compound UP/DOWN",
  );
  const uhLayers = renderPositionsLayersTable(
    positions.unorderedHorizontalLayers,
    "unordered horizontal",
    "via UP/DOWN links",
  );
  const uvLayers = renderPositionsLayersTable(
    positions.unorderedVerticalLayers,
    "unordered vertical",
    "via LEFT/RIGHT links");
  const layerDecisions = renderLayerDecisionsTable(
    positions.layerDecisions,
    positions.leaves ?? [],
  );
  const containers = renderContainerBoxesTable(
    positions.containerBoxes,
    positions.siblingOverlaps,
  );
  const before = formatLayoutLogBlock(
    positions.layoutBeforeLog,
    "No before-placement log — re-run the functional test to generate it",
  );
  const after = formatLayoutLogBlock(
    positions.layoutResultLog || layoutResultLogFallback,
    "No after-placement log — re-run the functional test to generate it",
  );
  return loadTemplate("positions.html")
    .replaceAll("__NAME__", escapeHtml(name))
    .replaceAll("__KIND__", escapeHtml(kind))
    .replaceAll("__VIEW_URL__", escapeHtml(viewUrl))
    .replaceAll("__SOURCE_URL__", escapeHtml(sourceUrl))
    .replaceAll("__POSITIONS_JSON_URL__", escapeHtml(positionsJsonUrl))
    .replace("__POSITIONS_DATA__", positionsData)
    .replace("__POSITIONS_CLIENT__", resultsAssetUrl("positions-rerun.ts"))
    .replace("__POSITIONS_SVG_CLIENT__", resultsAssetUrl("positions-svg.ts"))
    .replace("__LEAVES_SUMMARY__", escapeHtml(summary))
    .replace("__LEAVES_TABLE__", table)
    .replace("__H_LAYERS_SUMMARY__", escapeHtml(hLayers.summary))
    .replace("__H_LAYERS_TABLE__", hLayers.table)
    .replace("__V_LAYERS_SUMMARY__", escapeHtml(vLayers.summary))
    .replace("__V_LAYERS_TABLE__", vLayers.table)
    .replace("__UH_LAYERS_SUMMARY__", escapeHtml(uhLayers.summary))
    .replace("__UH_LAYERS_TABLE__", uhLayers.table)
    .replace("__UV_LAYERS_SUMMARY__", escapeHtml(uvLayers.summary))
    .replace("__UV_LAYERS_TABLE__", uvLayers.table)
    .replace("__LAYER_DECISIONS_SUMMARY__", escapeHtml(layerDecisions.summary))
    .replace("__LAYER_DECISIONS_TABLE__", layerDecisions.table)
    .replace("__CONTAINER_BOXES_SUMMARY__", escapeHtml(containers.summary))
    .replace("__CONTAINER_BOXES_TABLE__", containers.table)
    .replace("__LAYOUT_BEFORE_SUMMARY__", escapeHtml(before.summary))
    .replace("__LAYOUT_BEFORE_LOG__", before.html)
    .replace("__LAYOUT_LOG_SUMMARY__", escapeHtml(after.summary))
    .replace("__LAYOUT_RESULT_LOG__", after.html);
}

function renderContainerBoxesTable(
  boxes: PlacementContainerBox[] | undefined,
  overlaps: PlacementSiblingOverlap[] | undefined,
): { summary: string; table: string } {
  const list = boxes ?? [];
  const overlapList = overlaps ?? [];
  const body = list
    .map((box) => {
      const overlapping = overlapList.some((p) => p.a === box.id || p.b === box.id);
      return `<tr${overlapping ? ` class="assumption-violated"` : ""}>
          <td class="id">${escapeHtml(box.id)}</td>
          <td class="muted">${escapeHtml(box.parentId ?? "—")}</td>
          <td class="num">${escapeHtml(`${box.minH}..${box.maxH}`)}</td>
          <td class="num">${escapeHtml(`${box.minV}..${box.maxV}`)}</td>
        </tr>`;
    })
    .join("\n");
  const overlapText =
    overlapList.length === 0
      ? "no sibling overlap"
      : overlapList.map((p) => `${p.a}∩${p.b}`).join(", ");
  const table = `<table class="layers-table">
      <thead>
        <tr>
          <th>Container</th>
          <th>Parent</th>
          <th>H ranks</th>
          <th>V ranks</th>
        </tr>
      </thead>
      <tbody>
        ${body || `<tr><td colspan="4" class="muted">No container boxes</td></tr>`}
      </tbody>
    </table>`;
  return {
    summary: `${list.length} container${list.length === 1 ? "" : "s"} · ${overlapText}`,
    table,
  };
}

function formatLayoutLogBlock(
  raw: string | undefined,
  missingMessage: string,
): { summary: string; html: string } {
  const layoutLog = (raw ?? "").replace(/\s+$/, "");
  if (!layoutLog) {
    return { summary: "missing", html: missingMessage };
  }
  const lines = layoutLog.split("\n").length;
  return {
    summary: `${lines} group line${lines === 1 ? "" : "s"} (same as NGA log)`,
    html: escapeHtml(layoutLog),
  };
}

/**
 * Diagram viewer that paints `inputHtml` with the expected layout baseline
 * (same chrome as output `*.html`, but layout JSON is the expected file).
 */
export function renderExpectedView(opts: {
  kind: string;
  suite: string;
  name: string;
  inputHtml: string;
  layoutData: unknown;
}): string {
  const { kind, suite, name, inputHtml, layoutData } = opts;
  const title = escapeHtml(`${name} (expected)`);
  const layoutJson = JSON.stringify(layoutData).replaceAll("</", "<\\/");
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${title}</title>
    <style>
      body { margin: 1.25rem; font-family: system-ui, sans-serif; background: #f8fafc; color: #0f172a; }
      h1 { margin: 0 0 0.75rem; font-size: 1.1rem; font-weight: 500; }
      .badge {
        display: inline-block; margin-left: 0.5rem;
        font-size: 0.7rem; font-weight: 700; letter-spacing: 0.04em;
        text-transform: uppercase; color: #1d4ed8;
        border: 1px solid #93c5fd; background: #eff6ff;
        border-radius: 4px; padding: 0.15rem 0.4rem; vertical-align: middle;
      }
      #mount { display: inline-block; background: #fff; box-shadow: 0 1px 3px rgb(15 23 42 / 12%); }
      a.back { display: inline-block; margin-bottom: 0.75rem; color: #1d4ed8; font-size: 0.9rem; }
    </style>
  </head>
  <body>
    <a class="back" href="/results/?kind=${escapeHtml(kind)}">← all results</a>
    <h1>${escapeHtml(name)} <span class="badge">expected</span></h1>
    <div id="mount">
${inputHtml}
    </div>
    <script type="module">
      import { bootScene } from "@kite9/preview";
      const layoutData = ${layoutJson};
      const root = document.querySelector("kite9-diagram");
      if (!root) throw new Error("No <kite9-diagram> in document");
      root.setAttribute("mode", "edit");
      bootScene(layoutData, root);
    </script>
  </body>
</html>
`;
}
