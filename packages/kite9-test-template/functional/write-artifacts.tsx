/** Node-side artifact writers for Playwright functional runs. */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { LayoutData } from "@kite9/model";
import { renderToString } from "preact-render-to-string";
import type { FunctionalKind } from "./functional-kind.ts";

export type ArtifactPaths = {
  /** Package root that owns `outputs/` and `test/functional/expected/`. */
  packageRoot: string;
  /**
   * When true (default for layout kinds), write `outputs/{kind}/{suite}/{name}/`.
   * When false (`grid`), write `outputs/{suite}/{name}/`.
   */
  nestKindInOutputs?: boolean;
};

export function outputsDir(
  paths: ArtifactPaths,
  kind: FunctionalKind,
  suite: string,
  name: string,
): string {
  const nest =
    paths.nestKindInOutputs ?? (kind !== "grid" && kind !== "routes");
  return nest
    ? path.join(paths.packageRoot, "outputs", kind, suite, name)
    : path.join(paths.packageRoot, "outputs", suite, name);
}

export function expectedDir(paths: ArtifactPaths): string {
  return path.join(paths.packageRoot, "test/functional/expected");
}

/**
 * Browser viewer: actual + expected side by side when a baseline exists.
 * `layoutJsonUrl` should be a Vite-resolvable path when the HTML is served
 * outside the Vite root (e.g. `/@fs/.../name-layout.json`).
 */
export type BuildViewHtmlOpts = {
  layoutJsonUrl?: string;
  /** Suite folder — enables Accept & next on the preview server. */
  suite?: string;
  /** When false, hide the Accept button (baseline already matches). */
  canAccept?: boolean;
};

const VIEW_CSS = readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), "view.css"),
  "utf8",
);

const VIEW_BOOT_MODULE = "@kite9/test-template/functional/view-boot.ts";

type ViewPageProps = {
  name: string;
  kind: FunctionalKind;
  inputHtml: string;
  layoutJsonUrl: string;
  expectedUrl: string;
  suite?: string;
  canAccept: boolean;
  resultsUrl: string;
};

/** Short entry script; logic lives in {@link ./view-boot.ts}. */
function viewEntryScript(props: {
  layoutJsonUrl: string;
  expectedUrl: string;
  resultsUrl: string;
}): string {
  const config = {
    expectedUrl: props.expectedUrl,
    resultsUrl: props.resultsUrl,
  };
  return `
import actualLayout from ${JSON.stringify(props.layoutJsonUrl)};
import { bootCompareView } from ${JSON.stringify(VIEW_BOOT_MODULE)};
await bootCompareView(actualLayout, ${JSON.stringify(config)});
`;
}

function AcceptBar(props: {
  kind: FunctionalKind;
  suite: string;
  name: string;
  canAccept: boolean;
}) {
  if (!props.canAccept) {
    return (
      <div class="actions">
        <span class="accept-done">Baseline matches actual</span>
      </div>
    );
  }
  return (
    <div class="actions">
      <button
        type="button"
        class="accept-next"
        id="accept-next"
        data-kind={props.kind}
        data-suite={props.suite}
        data-name={props.name}
      >
        Accept & next
      </button>
      <span class="accept-status" id="accept-status" hidden />
    </div>
  );
}

function ViewPage(props: ViewPageProps) {
  const mount = { __html: props.inputHtml };
  return (
    <html lang="en">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>{props.name}</title>
        <style dangerouslySetInnerHTML={{ __html: VIEW_CSS }} />
      </head>
      <body>
        <a class="back" href={`/results/?kind=${props.kind}`}>
          ← all results
        </a>
        <h1>{props.name}</h1>
        {props.suite ? (
          <AcceptBar
            kind={props.kind}
            suite={props.suite}
            name={props.name}
            canAccept={props.canAccept}
          />
        ) : null}
        <div class="compare">
          <section class="panel actual">
            <h2>Actual</h2>
            <div class="mount" id="mount-actual" dangerouslySetInnerHTML={mount} />
          </section>
          <section class="panel expected" id="expected-panel">
            <h2>Expected</h2>
            <div
              class="mount"
              id="mount-expected"
              dangerouslySetInnerHTML={mount}
            />
            <p class="expected-missing" id="expected-missing" hidden>
              No expected baseline yet.
            </p>
          </section>
        </div>
        <script
          type="module"
          dangerouslySetInnerHTML={{
            __html: viewEntryScript({
              layoutJsonUrl: props.layoutJsonUrl,
              expectedUrl: props.expectedUrl,
              resultsUrl: props.resultsUrl,
            }),
          }}
        />
      </body>
    </html>
  );
}

export function buildViewHtml(
  name: string,
  inputHtml: string,
  kind: FunctionalKind,
  layoutJsonUrlOrOpts: string | BuildViewHtmlOpts = `./${name}-layout.json`,
): string {
  const opts: BuildViewHtmlOpts =
    typeof layoutJsonUrlOrOpts === "string"
      ? { layoutJsonUrl: layoutJsonUrlOrOpts }
      : layoutJsonUrlOrOpts;
  const layoutJsonUrl = opts.layoutJsonUrl ?? `./${name}-layout.json`;
  const suite = opts.suite;
  const canAccept = opts.canAccept !== false && !!suite;
  return (
    "<!doctype html>\n" +
    renderToString(
      <ViewPage
        name={name}
        kind={kind}
        inputHtml={inputHtml}
        layoutJsonUrl={layoutJsonUrl}
        expectedUrl={`/expected/${kind}/${name}`}
        suite={suite}
        canAccept={canAccept}
        resultsUrl={`/results/?kind=${kind}`}
      />,
    )
  );
}

export function writeLayoutArtifacts(
  paths: ArtifactPaths,
  kind: FunctionalKind,
  suite: string,
  name: string,
  inputHtml: string,
  layoutData: LayoutData,
): string {
  const dir = outputsDir(paths, kind, suite, name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, `${name}-input.html`), inputHtml, "utf8");
  writeFileSync(
    path.join(dir, `${name}-layout.json`),
    `${JSON.stringify(layoutData, null, 2)}\n`,
    "utf8",
  );
  const nest = paths.nestKindInOutputs ?? kind !== "grid";
  // Outside Vite root (grid): import via /@fs so transform resolves the JSON.
  const layoutJsonUrl = nest
    ? `./${name}-layout.json`
    : `/@fs${path.join(dir, `${name}-layout.json`).split(path.sep).join("/")}`;
  writeFileSync(
    path.join(dir, `${name}.html`),
    buildViewHtml(name, inputHtml, kind, layoutJsonUrl),
    "utf8",
  );
  return dir;
}
