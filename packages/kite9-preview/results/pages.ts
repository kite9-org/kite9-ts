/** Server-side HTML for the functional results Vite middleware. */

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type {
  PlacementCompoundLayout,
  PlacementDebug,
  PlacementLayer,
  PlacementLayerDecision,
  PlacementLeaf,
} from "@kite9/model";
import { prettyDiagramHtml } from "./pretty-html.js";

export { prettyDiagramHtml } from "./pretty-html.js";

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
  kind: "exit" | "internal",
): string {
  if (options == null || options.length === 0) return "—";
  return options
    .map((o) => {
      const part =
        kind === "exit"
          ? (o.exitScore ?? o.score)
          : (o.internalScore ?? 0);
      return `${o.layout} (${part})`;
    })
    .join(", ");
}

function renderLayerDecisionsTable(
  rows: PlacementLayerDecision[] | undefined,
): { summary: string; table: string } {
  const list = rows ?? [];
  const body = list
    .map(
      (r) => `<tr>
          <td class="num">${escapeHtml(String(r.order))}</td>
          <td class="num">${escapeHtml(String(r.groupNumber))}</td>
          <td class="num">${r.networkSize == null ? "—" : escapeHtml(String(r.networkSize))}</td>
          <td class="num">${escapeHtml(String(r.groupSize))}</td>
          <td class="num">${escapeHtml(String(r.leafOverlap))}</td>
          <td class="id">${escapeHtml(r.axis)}</td>
          <td class="id${r.leafOverlap === 0 ? " noop" : ""}">${escapeHtml(r.chosen)}</td>
          <td class="muted">${escapeHtml(formatDecisionOptions(r.options, "exit"))}</td>
          <td class="muted">${escapeHtml(formatDecisionOptions(r.options, "internal"))}</td>
          <td class="muted">${escapeHtml(r.layoutSetPoint ?? "null")}</td>
          <td class="labels">${escapeHtml(r.aLabel)}</td>
          <td class="labels">${escapeHtml(r.bLabel)}</td>
        </tr>`,
    )
    .join("\n");
  const table = `<table class="layers-table">
      <thead>
        <tr>
          <th>#</th>
          <th>Group</th>
          <th>Network</th>
          <th>Size</th>
          <th>Leaf overlap</th>
          <th>Axis</th>
          <th>Chosen</th>
          <th>External</th>
          <th>Internal</th>
          <th>Set point</th>
          <th>A</th>
          <th>B</th>
        </tr>
      </thead>
      <tbody>
        ${body || `<tr><td colspan="12" class="muted">No layer decisions</td></tr>`}
      </tbody>
    </table>`;
  return {
    summary: `${list.length} decision${list.length === 1 ? "" : "s"} (prescribed then queue)`,
    table,
  };
}

function renderPlaneLayoutsTable(
  rows: PlacementCompoundLayout[] | undefined,
  planeLabel: string,
): { summary: string; table: string } {
  const list = rows ?? [];
  const body = list
    .map(
      (r) => `<tr>
          <td class="num">${escapeHtml(String(r.groupNumber))}</td>
          <td class="id">${escapeHtml(r.layout ?? "null")}</td>
          <td class="muted">${escapeHtml(r.layoutSetPoint ?? "null")}</td>
          <td class="muted">${r.layoutRequired ? "LR" : "—"}</td>
          <td class="muted">${escapeHtml(r.position)}</td>
          <td class="labels">${escapeHtml(r.aLabel)}</td>
          <td class="labels">${escapeHtml(r.bLabel)}</td>
        </tr>`,
    )
    .join("\n");
  const table = `<table class="layers-table">
      <thead>
        <tr>
          <th>Group</th>
          <th>Layout</th>
          <th>Set point</th>
          <th>LR</th>
          <th>Position</th>
          <th>A</th>
          <th>B</th>
        </tr>
      </thead>
      <tbody>
        ${body || `<tr><td colspan="7" class="muted">No ${escapeHtml(planeLabel)} compounds</td></tr>`}
      </tbody>
    </table>`;
  return {
    summary: `${list.length} ${planeLabel} compound${list.length === 1 ? "" : "s"}`,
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
  const positionsUrl = `/outputs/${kind}/${suite}/${name}/${name}-positions.png`;
  const positionsJsonUrl = `/outputs/${kind}/${suite}/${name}/${name}-positions.json`;
  const sourceUrl = `/source/${kind}/${suite}/${name}`;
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
    "via LEFT/RIGHT links",
  );
  const leftRight = renderPlaneLayoutsTable(
    positions.leftRightLayouts,
    "LEFT/RIGHT",
  );
  const upDown = renderPlaneLayoutsTable(positions.upDownLayouts, "UP/DOWN");
  const layerDecisions = renderLayerDecisionsTable(positions.layerDecisions);
  const rawLayoutLog =
    positions.layoutResultLog || layoutResultLogFallback || "";
  const layoutLog = rawLayoutLog.replace(/\s+$/, "");
  const hasLayoutLog = layoutLog.length > 0;
  const layoutLogHtml = hasLayoutLog
    ? escapeHtml(layoutLog)
    : "No layout-result log — re-run the functional test to generate it";
  const layoutLogLines = hasLayoutLog ? layoutLog.split("\n").length : 0;
  const layoutLogSummary = hasLayoutLog
    ? `${layoutLogLines} group line${layoutLogLines === 1 ? "" : "s"} (same as NGA log)`
    : "missing";
  return loadTemplate("positions.html")
    .replaceAll("__NAME__", escapeHtml(name))
    .replaceAll("__KIND__", escapeHtml(kind))
    .replaceAll("__VIEW_URL__", escapeHtml(viewUrl))
    .replaceAll("__SOURCE_URL__", escapeHtml(sourceUrl))
    .replaceAll("__POSITIONS_URL__", escapeHtml(positionsUrl))
    .replaceAll("__POSITIONS_JSON_URL__", escapeHtml(positionsJsonUrl))
    .replace("__POSITIONS_CLIENT__", resultsAssetUrl("positions-rerun.ts"))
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
    .replace("__LEFT_RIGHT_SUMMARY__", escapeHtml(leftRight.summary))
    .replace("__LEFT_RIGHT_TABLE__", leftRight.table)
    .replace("__UP_DOWN_SUMMARY__", escapeHtml(upDown.summary))
    .replace("__UP_DOWN_TABLE__", upDown.table)
    .replace("__LAYER_DECISIONS_SUMMARY__", escapeHtml(layerDecisions.summary))
    .replace("__LAYER_DECISIONS_TABLE__", layerDecisions.table)
    .replace("__LAYOUT_LOG_SUMMARY__", escapeHtml(layoutLogSummary))
    .replace("__LAYOUT_RESULT_LOG__", layoutLogHtml);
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
