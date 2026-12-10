/**
 * Vite middleware: functional test results index, Accept API, and
 * `/outputs` artifact serving.
 */

import { spawn, type ChildProcess } from "node:child_process";
import {
  readdirSync,
  readFileSync,
  existsSync,
  statSync,
  mkdirSync,
  writeFileSync,
} from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { PlacementDebug } from "@kite9/model";
import type { Plugin, ViteDevServer } from "vite";
import {
  isFunctionalKind,
  type FunctionalKind,
} from "../src/functional/functional-kind.js";
import type { TestResultMeta } from "../src/functional/test-result.js";
import { classifyTestError } from "./fail-reason.js";
import {
  renderExpectedView,
  renderResultsIndex,
  renderPositionsView,
  renderSourceText,
  renderSourceView,
} from "./pages.js";

const previewRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const packages = path.resolve(previewRoot, "..");
/** All functional suites (display/layout/grid/routes/…) are hosted by preview. */
const layoutOutputsRoot = path.join(previewRoot, "outputs");
const functionalRoot = path.join(previewRoot, "test/functional");

type RerunStatus = {
  kind: FunctionalKind;
  /** When set, Playwright `-g` filter for a single test title. */
  name?: string;
  status: "running" | "passed" | "failed";
  startedAt: string;
  finishedAt?: string;
  exitCode?: number | null;
  /** Last ~4KB of combined stdout/stderr for the UI. */
  logTail: string;
};

let rerunChild: ChildProcess | null = null;
let rerunState: RerunStatus | null = null;

function appendRerunLog(chunk: string): void {
  if (!rerunState) return;
  const next = `${rerunState.logTail}${chunk}`;
  rerunState.logTail =
    next.length > 4096 ? next.slice(next.length - 4096) : next;
}

function startSuiteRerun(
  kind: FunctionalKind,
  name?: string,
): { ok: true; rerun: RerunStatus } | { error: string } {
  if (rerunChild && rerunState?.status === "running") {
    const running =
      rerunState.name != null
        ? `${rerunState.kind}/${rerunState.name}`
        : rerunState.kind;
    return {
      error: `Already running ${running} (started ${rerunState.startedAt})`,
    };
  }

  const startedAt = new Date().toISOString();
  rerunState = {
    kind,
    ...(name != null ? { name } : {}),
    status: "running",
    startedAt,
    logTail: "",
  };

  const args = ["exec", "playwright", "test", `--project=${kind}`];
  if (name != null) {
    args.push("-g", name);
  }
  const child = spawn("pnpm", args, {
    cwd: previewRoot,
    env: { ...process.env, FORCE_COLOR: "0" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  rerunChild = child;

  child.stdout?.setEncoding("utf8");
  child.stderr?.setEncoding("utf8");
  child.stdout?.on("data", (c: string) => appendRerunLog(c));
  child.stderr?.on("data", (c: string) => appendRerunLog(c));
  child.on("error", (err) => {
    appendRerunLog(`\n${err.message}\n`);
    if (rerunState?.startedAt === startedAt) {
      rerunState.status = "failed";
      rerunState.finishedAt = new Date().toISOString();
      rerunState.exitCode = 1;
    }
    if (rerunChild === child) rerunChild = null;
  });
  child.on("close", (code) => {
    if (rerunState?.startedAt === startedAt) {
      rerunState.status = code === 0 ? "passed" : "failed";
      rerunState.finishedAt = new Date().toISOString();
      rerunState.exitCode = code;
    }
    if (rerunChild === child) rerunChild = null;
  });

  return { ok: true, rerun: { ...rerunState } };
}

function expectedRootFor(kind: FunctionalKind): string {
  return path.join(functionalRoot, kind, "expected");
}

function resultDir(
  kind: FunctionalKind,
  suite: string,
  name: string,
): string {
  return path.join(layoutOutputsRoot, kind, suite, name);
}

function publicBase(
  kind: FunctionalKind,
  suite: string,
  name: string,
): string {
  return `/outputs/${kind}/${suite}/${name}/${name}`;
}

type ResultRow = {
  kind: FunctionalKind;
  suite: string;
  name: string;
  status: string;
  at: string;
  error?: string;
  failKind?: string;
  failSummary?: string;
  failDetail?: string;
  viewUrl: string;
  previewUrl?: string;
  positionsUrl?: string;
  /** HTML viewer: positions PNG beside RHD leaves table. */
  positionsViewUrl?: string;
  compactionUrl?: string;
  logUrl?: string;
  /** Actual `*-layout.json` under outputs/. */
  layoutJsonUrl?: string;
  sourceUrl?: string;
  /** Baseline layout JSON when present under test/functional/{kind}/expected. */
  expectedUrl?: string;
  /** Diagram viewer painted with the expected layout baseline. */
  expectedViewUrl?: string;
  canAccept: boolean;
  metrics?: {
    totalMs?: number;
    connecteds?: number;
    connections?: number;
  };
};

function isSafeSegment(s: string): boolean {
  return /^[A-Za-z0-9_.-]+$/.test(s);
}

function actualLayoutPath(
  kind: FunctionalKind,
  suite: string,
  name: string,
): string {
  return path.join(resultDir(kind, suite, name), `${name}-layout.json`);
}

function expectedLayoutPath(kind: FunctionalKind, name: string): string {
  return path.join(expectedRootFor(kind), `${name}.json`);
}

/** Expected baselines may still use id→placement maps; bootScene needs an array. */
function normalizeExpectedLayout(raw: unknown): unknown {
  if (!raw || typeof raw !== "object") return raw;
  const data = raw as Record<string, unknown>;
  const placements = data.placements;
  if (
    placements &&
    !Array.isArray(placements) &&
    typeof placements === "object"
  ) {
    return {
      ...data,
      placements: Object.entries(placements as Record<string, object>).map(
        ([id, p]) => ({ id, ...p }),
      ),
    };
  }
  return raw;
}

function comparesExpected(
  kind: FunctionalKind,
  suite: string,
  name: string,
): boolean {
  if (
    kind === "display" ||
    kind === "grid" ||
    kind === "routes" ||
    kind === "directed" ||
    kind === "prioritisation"
  ) {
    return true;
  }
  if (kind !== "contradictions") return false;
  try {
    const meta = JSON.parse(
      readFileSync(path.join(resultDir(kind, suite, name), "result.json"), "utf8"),
    ) as Partial<TestResultMeta>;
    return meta.compareExpected === true;
  } catch {
    return false;
  }
}

function canAcceptLayout(
  kind: FunctionalKind,
  suite: string,
  name: string,
): boolean {
  if (!comparesExpected(kind, suite, name)) return false;
  const actualPath = actualLayoutPath(kind, suite, name);
  if (!existsSync(actualPath)) return false;
  const expectedPath = expectedLayoutPath(kind, name);
  if (!existsSync(expectedPath)) return true;
  try {
    const actual = JSON.parse(readFileSync(actualPath, "utf8"));
    const expected = JSON.parse(readFileSync(expectedPath, "utf8"));
    return JSON.stringify(actual) !== JSON.stringify(expected);
  } catch {
    return true;
  }
}

function scanKindSuite(
  kind: FunctionalKind,
  suite: string,
  suiteDir: string,
  rows: ResultRow[],
): void {
  for (const name of readdirSync(suiteDir)) {
    const dir = path.join(suiteDir, name);
    if (!statSync(dir).isDirectory()) continue;
    const html = path.join(dir, `${name}.html`);
    const metaFile = path.join(dir, "result.json");
    if (!existsSync(html) && !existsSync(metaFile)) continue;

    let status = "unknown";
    let at = existsSync(html)
      ? statSync(html).mtime.toISOString()
      : statSync(metaFile).mtime.toISOString();
    let error: string | undefined;
    let metrics: ResultRow["metrics"];
    if (existsSync(metaFile)) {
      try {
        const meta = JSON.parse(readFileSync(metaFile, "utf8")) as {
          status?: string;
          at?: string;
          error?: string;
          metrics?: ResultRow["metrics"];
        };
        status = meta.status ?? status;
        at = meta.at ?? at;
        error = meta.error;
        metrics = meta.metrics;
      } catch {
        /* ignore corrupt meta */
      }
    }

    const base = publicBase(kind, suite, name);
    const png = path.join(dir, `${name}.png`);
    const positions = path.join(dir, `${name}-positions.png`);
    const compaction = path.join(dir, `${name}-compaction.png`);
    const logFile = path.join(dir, `${name}-log.txt`);
    const inputHtml = path.join(dir, `${name}-input.html`);
    const classified =
      status === "failed" ? classifyTestError(error) : undefined;
    rows.push({
      kind,
      suite,
      name,
      status,
      at,
      error,
      failKind: classified?.kind,
      failSummary: classified?.summary,
      failDetail: classified?.detail,
      viewUrl: existsSync(html) ? `${base}.html` : "",
      previewUrl: existsSync(png) ? `${base}.png` : undefined,
      positionsUrl: existsSync(positions) ? `${base}-positions.png` : undefined,
      positionsViewUrl: existsSync(positions)
        ? `/positions-view/${kind}/${suite}/${name}`
        : undefined,
      compactionUrl: existsSync(compaction)
        ? `${base}-compaction.png`
        : undefined,
      logUrl: existsSync(logFile) ? `${base}-log.txt` : undefined,
      layoutJsonUrl: existsSync(actualLayoutPath(kind, suite, name))
        ? `${base}-layout.json`
        : undefined,
      sourceUrl: existsSync(inputHtml)
        ? `/source/${kind}/${suite}/${name}`
        : undefined,
      expectedUrl: existsSync(expectedLayoutPath(kind, name))
        ? `/expected/${kind}/${name}`
        : undefined,
      expectedViewUrl:
        existsSync(expectedLayoutPath(kind, name)) && existsSync(inputHtml)
          ? `/expected-view/${kind}/${suite}/${name}`
          : undefined,
      canAccept: canAcceptLayout(kind, suite, name),
      metrics,
    });
  }
}

function scanResults(): ResultRow[] {
  const rows: ResultRow[] = [];

  if (existsSync(layoutOutputsRoot)) {
    for (const kindName of readdirSync(layoutOutputsRoot)) {
      const kindDir = path.join(layoutOutputsRoot, kindName);
      if (!statSync(kindDir).isDirectory() || kindName.startsWith(".")) continue;
      if (!isFunctionalKind(kindName)) continue;
      for (const suite of readdirSync(kindDir)) {
        const suiteDir = path.join(kindDir, suite);
        if (!statSync(suiteDir).isDirectory() || suite.startsWith(".")) continue;
        scanKindSuite(kindName, suite, suiteDir, rows);
      }
    }
  }

  rows.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  return rows;
}

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on("error", reject);
  });
}

/** Next output HTML that still needs Accept, same kind, after (suite,name). */
function nextAcceptViewUrl(
  kind: FunctionalKind,
  suite: string,
  name: string,
): string | undefined {
  const rows = scanResults()
    .filter((r) => r.kind === kind && r.canAccept && r.viewUrl)
    .sort(
      (a, b) =>
        a.suite.localeCompare(b.suite) || a.name.localeCompare(b.name),
    );
  if (rows.length === 0) return undefined;
  const cur = `${suite}/${name}`;
  const after = rows.find(
    (r) => `${r.suite}/${r.name}`.localeCompare(cur) > 0,
  );
  if (after) return after.viewUrl;
  // Wrap, but never return the current page (Next without Accept).
  const firstOther = rows.find((r) => `${r.suite}/${r.name}` !== cur);
  return firstOther?.viewUrl;
}

function acceptLayout(
  kind: FunctionalKind,
  suite: string,
  name: string,
): { ok: true; nextViewUrl?: string } | { error: string } {
  if (!isSafeSegment(suite) || !isSafeSegment(name)) {
    return { error: "Invalid suite or name" };
  }
  if (!comparesExpected(kind, suite, name)) {
    return { error: "This test does not compare an expected layout" };
  }
  const actualPath = actualLayoutPath(kind, suite, name);
  if (!existsSync(actualPath)) {
    return { error: `Actual layout missing: ${kind}/${suite}/${name}` };
  }
  let layout: unknown;
  try {
    layout = JSON.parse(readFileSync(actualPath, "utf8"));
  } catch {
    return { error: "Actual layout is not valid JSON" };
  }
  // RHD placement debug is not part of expected baselines.
  if (layout && typeof layout === "object" && "debug" in layout) {
    const { debug: _debug, ...rest } = layout as Record<string, unknown>;
    layout = rest;
  }

  const expectedRoot = expectedRootFor(kind);
  mkdirSync(expectedRoot, { recursive: true });
  writeFileSync(
    expectedLayoutPath(kind, name),
    `${JSON.stringify(layout, null, 2)}\n`,
    "utf8",
  );

  const metaFile = path.join(resultDir(kind, suite, name), "result.json");
  if (existsSync(metaFile)) {
    try {
      const meta = JSON.parse(readFileSync(metaFile, "utf8")) as Record<
        string,
        unknown
      >;
      meta.status = "passed";
      delete meta.error;
      meta.at = new Date().toISOString();
      writeFileSync(metaFile, `${JSON.stringify(meta, null, 2)}\n`, "utf8");
    } catch {
      /* leave meta alone */
    }
  }

  return { ok: true, nextViewUrl: nextAcceptViewUrl(kind, suite, name) };
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

function mountOutputsTree(
  server: ViteDevServer,
  urlPrefix: string,
  outputsRoot: string,
): void {
  const base = urlPrefix.endsWith("/") ? urlPrefix.slice(0, -1) : urlPrefix;
  server.middlewares.use(async (req, res, next) => {
    const raw = req.url ?? "";
    const q = raw.indexOf("?");
    const pathname = q >= 0 ? raw.slice(0, q) : raw;
    const search = q >= 0 ? raw.slice(q) : "";
    if (!pathname.startsWith(`${base}/`)) {
      next();
      return;
    }
    const rel = decodeURIComponent(pathname.slice(base.length + 1));
    if (rel.includes("..")) {
      res.statusCode = 400;
      res.end("Bad path");
      return;
    }
    const filePath = path.join(outputsRoot, rel);
    if (!existsSync(filePath) || !statSync(filePath).isFile()) {
      res.statusCode = 404;
      res.end("Not found");
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    if (ext === ".html") {
      try {
        const name = path.basename(filePath, ".html");
        const dir = path.dirname(filePath);
        const inputPath = path.join(dir, `${name}-input.html`);
        const layoutPath = path.join(dir, `${name}-layout.json`);
        let html: string;
        if (existsSync(inputPath) && existsSync(layoutPath)) {
          const outputKind = rel.split("/")[0] ?? "";
          const kind = isFunctionalKind(outputKind) ? outputKind : "display";
          const layoutJsonUrl = `./${name}-layout.json`;
          const writeArtifactsPath = path.resolve(
            previewRoot,
            "src/functional/write-artifacts.tsx",
          );
          const { buildViewHtml } = (await server.ssrLoadModule(
            writeArtifactsPath,
          )) as {
            buildViewHtml: (
              name: string,
              inputHtml: string,
              kind: FunctionalKind,
              opts: {
                layoutJsonUrl: string;
                suite: string;
                compareExpected?: boolean;
                canAccept: boolean;
                positionsViewUrl?: string | null;
              },
            ) => string;
          };
          const parts = rel.split("/").filter(Boolean);
          // outputs/{kind}/{suite}/{name}/{name}.html
          const suiteFromRel = parts.length >= 4 ? parts[1]! : parts[0]!;
          const positionsPng = path.join(dir, `${name}-positions.png`);
          html = buildViewHtml(name, readFileSync(inputPath, "utf8"), kind, {
            layoutJsonUrl,
            suite: suiteFromRel,
            compareExpected: comparesExpected(kind, suiteFromRel, name),
            canAccept: canAcceptLayout(kind, suiteFromRel, name),
            positionsViewUrl: existsSync(positionsPng)
              ? `/positions-view/${kind}/${suiteFromRel}/${name}`
              : null,
          });
        } else {
          html = readFileSync(filePath, "utf8");
        }
        // Do not use transformIndexHtml here: it rewrites inline modules to
        // `*.html?html-proxy` which this middleware would then serve as
        // text/html (MIME error). Keep the inline `<script type="module">`
        // and inject the Vite client; imports resolve via normal Vite URLs.
        if (!html.includes("/@vite/client")) {
          html = html.replace(
            /<head([^>]*)>/i,
            `<head$1>\n  <script type="module" src="/@vite/client"></script>`,
          );
        }
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.end(html);
      } catch (e) {
        res.statusCode = 500;
        res.end(e instanceof Error ? e.message : String(e));
      }
      return;
    }
    req.url = `/@fs${filePath}${search}`;
    next();
  });
}

/** Results index (`/results`), Accept API, source views, artifact trees. */
export function kite9ResultsPlugin(): Plugin {
  return {
    name: "kite9-preview-results",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const rawUrl = req.url ?? "";
        const url = rawUrl.split("?")[0];
        const qs = new URL(rawUrl, "http://local").searchParams;

        const sourceMatch = url?.match(
          /^\/source\/([^/]+)\/([^/]+)\/([^/]+)\/?$/,
        );
        if (sourceMatch) {
          const kind = decodeURIComponent(sourceMatch[1]!);
          const suite = decodeURIComponent(sourceMatch[2]!);
          const name = decodeURIComponent(sourceMatch[3]!);
          if (
            !isFunctionalKind(kind) ||
            !isSafeSegment(suite) ||
            !isSafeSegment(name)
          ) {
            res.statusCode = 400;
            res.end("Invalid kind, suite, or name");
            return;
          }
          const inputPath = path.join(
            resultDir(kind, suite, name),
            `${name}-input.html`,
          );
          if (!existsSync(inputPath)) {
            res.statusCode = 404;
            res.end("Input HTML missing");
            return;
          }
          const fragment = readFileSync(inputPath, "utf8");
          if (qs.get("format") === "text") {
            res.setHeader("Content-Type", "text/plain; charset=utf-8");
            res.end(renderSourceText(fragment));
            return;
          }
          res.setHeader("Content-Type", "text/html; charset=utf-8");
          res.end(renderSourceView(kind, suite, name, fragment));
          return;
        }

        const positionsViewMatch = url?.match(
          /^\/positions-view\/([^/]+)\/([^/]+)\/([^/]+)\/?$/,
        );
        if (positionsViewMatch) {
          const kind = decodeURIComponent(positionsViewMatch[1]!);
          const suite = decodeURIComponent(positionsViewMatch[2]!);
          const name = decodeURIComponent(positionsViewMatch[3]!);
          if (
            !isFunctionalKind(kind) ||
            !isSafeSegment(suite) ||
            !isSafeSegment(name)
          ) {
            res.statusCode = 400;
            res.end("Invalid kind, suite, or name");
            return;
          }
          const dir = resultDir(kind, suite, name);
          const positionsPath = path.join(dir, `${name}-positions.png`);
          const positionsJsonPath = path.join(dir, `${name}-positions.json`);
          const logPath = path.join(dir, `${name}-log.txt`);
          if (!existsSync(positionsPath)) {
            res.statusCode = 404;
            res.end("Positions PNG missing");
            return;
          }
          if (!existsSync(positionsJsonPath)) {
            res.statusCode = 404;
            res.end(
              "Positions JSON missing — re-run the functional test to generate it",
            );
            return;
          }
          let positions: unknown;
          try {
            positions = JSON.parse(readFileSync(positionsJsonPath, "utf8"));
          } catch {
            res.statusCode = 500;
            res.end("Invalid positions JSON");
            return;
          }
          let layoutResultLogFallback: string | undefined;
          if (existsSync(logPath)) {
            try {
              layoutResultLogFallback = readFileSync(logPath, "utf8")
                .split(/\r?\n/)
                .filter((line) => line.startsWith("NGA "))
                .map((line) => line.slice(4))
                .join("\n");
            } catch {
              layoutResultLogFallback = undefined;
            }
          }
          res.setHeader("Content-Type", "text/html; charset=utf-8");
          res.end(
            renderPositionsView({
              kind,
              suite,
              name,
              positions: positions as Partial<PlacementDebug>,
              layoutResultLogFallback,
            }),
          );
          return;
        }

        const expectedMatch = url?.match(/^\/expected\/([^/]+)\/([^/]+)\/?$/);
        if (expectedMatch) {
          const kind = decodeURIComponent(expectedMatch[1]!);
          const name = decodeURIComponent(expectedMatch[2]!);
          if (!isFunctionalKind(kind) || !isSafeSegment(name)) {
            res.statusCode = 400;
            res.end("Invalid kind or name");
            return;
          }
          const expectedPath = expectedLayoutPath(kind, name);
          if (!existsSync(expectedPath)) {
            res.statusCode = 404;
            res.end("Expected layout missing");
            return;
          }
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          res.end(readFileSync(expectedPath, "utf8"));
          return;
        }

        const expectedViewMatch = url?.match(
          /^\/expected-view\/([^/]+)\/([^/]+)\/([^/]+)\/?$/,
        );
        if (expectedViewMatch) {
          const kind = decodeURIComponent(expectedViewMatch[1]!);
          const suite = decodeURIComponent(expectedViewMatch[2]!);
          const name = decodeURIComponent(expectedViewMatch[3]!);
          if (
            !isFunctionalKind(kind) ||
            !isSafeSegment(suite) ||
            !isSafeSegment(name)
          ) {
            res.statusCode = 400;
            res.end("Invalid kind, suite, or name");
            return;
          }
          const expectedPath = expectedLayoutPath(kind, name);
          const inputPath = path.join(
            resultDir(kind, suite, name),
            `${name}-input.html`,
          );
          if (!existsSync(expectedPath)) {
            res.statusCode = 404;
            res.end("Expected layout missing");
            return;
          }
          if (!existsSync(inputPath)) {
            res.statusCode = 404;
            res.end("Input HTML missing");
            return;
          }
          let layoutData: unknown;
          try {
            layoutData = normalizeExpectedLayout(
              JSON.parse(readFileSync(expectedPath, "utf8")),
            );
          } catch {
            res.statusCode = 500;
            res.end("Expected layout is not valid JSON");
            return;
          }
          const html = renderExpectedView({
            kind,
            suite,
            name,
            inputHtml: readFileSync(inputPath, "utf8"),
            layoutData,
          });
          void server
            .transformIndexHtml(url, html)
            .then((transformed) => {
              res.setHeader("Content-Type", "text/html; charset=utf-8");
              res.end(transformed);
            })
            .catch((e) => {
              res.statusCode = 500;
              res.end(e instanceof Error ? e.message : String(e));
            });
          return;
        }

        if (url === "/api/accept" && req.method === "POST") {
          void readJsonBody(req)
            .then((body) => {
              const { kind, suite, name } = (body ?? {}) as {
                kind?: string;
                suite?: string;
                name?: string;
              };
              if (!kind || !suite || !name || !isFunctionalKind(kind)) {
                sendJson(res, 400, {
                  error: "kind, suite and name required",
                });
                return;
              }
              const result = acceptLayout(kind, suite, name);
              if ("error" in result) {
                sendJson(res, 400, result);
                return;
              }
              sendJson(res, 200, result);
            })
            .catch((e) => {
              sendJson(res, 400, {
                error: e instanceof Error ? e.message : String(e),
              });
            });
          return;
        }

        if (url === "/api/next" && req.method === "POST") {
          void readJsonBody(req)
            .then((body) => {
              const { kind, suite, name } = (body ?? {}) as {
                kind?: string;
                suite?: string;
                name?: string;
              };
              if (!kind || !suite || !name || !isFunctionalKind(kind)) {
                sendJson(res, 400, {
                  error: "kind, suite and name required",
                });
                return;
              }
              if (!isSafeSegment(suite) || !isSafeSegment(name)) {
                sendJson(res, 400, { error: "Invalid suite or name" });
                return;
              }
              sendJson(res, 200, {
                nextViewUrl: nextAcceptViewUrl(kind, suite, name),
              });
            })
            .catch((e) => {
              sendJson(res, 400, {
                error: e instanceof Error ? e.message : String(e),
              });
            });
          return;
        }

        if (url === "/api/rerun" && req.method === "GET") {
          sendJson(res, 200, { rerun: rerunState });
          return;
        }

        if (url === "/api/rerun" && req.method === "POST") {
          void readJsonBody(req)
            .then((body) => {
              const { kind, name } = (body ?? {}) as {
                kind?: string;
                name?: string;
              };
              if (!kind || !isFunctionalKind(kind)) {
                sendJson(res, 400, { error: "kind required" });
                return;
              }
              if (name != null && !isSafeSegment(name)) {
                sendJson(res, 400, { error: "invalid name" });
                return;
              }
              const result = startSuiteRerun(kind, name);
              if ("error" in result) {
                sendJson(res, 409, result);
                return;
              }
              sendJson(res, 200, result);
            })
            .catch((e) => {
              sendJson(res, 400, {
                error: e instanceof Error ? e.message : String(e),
              });
            });
          return;
        }

        if (url === "/api/results") {
          sendJson(res, 200, scanResults());
          return;
        }
        if (
          url === "/results" ||
          url === "/results/" ||
          url === "/results/index.html"
        ) {
          res.setHeader("Content-Type", "text/html; charset=utf-8");
          res.end(renderResultsIndex(scanResults()));
          return;
        }
        next();
      });

      mountOutputsTree(server, "/outputs", layoutOutputsRoot);
    },
  };
}

export { packages as previewPackagesRoot, previewRoot };
