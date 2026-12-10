/** Browser boot for functional compare views (actual vs expected). */

import type { LayoutData } from "@kite9/model";
import { bootScene } from "../boot-scene.js";
import toggleGridCss from "./toggle-grid.css?inline";

export type CompareViewConfig = {
  expectedUrl: string;
  resultsUrl: string;
  /** When false, skip loading / painting the Expected panel. */
  compareExpected?: boolean;
  /** Pretty light-DOM text from `/source/...`. */
  sourceUrl?: string;
};

function normalizeLayout(data: unknown): LayoutData {
  if (!data || typeof data !== "object") {
    throw new Error("Expected layout JSON object");
  }
  const record = data as Record<string, unknown>;
  const placements = record.placements;
  if (
    placements &&
    !Array.isArray(placements) &&
    typeof placements === "object"
  ) {
    return {
      ...record,
      placements: Object.entries(placements as Record<string, object>).map(
        ([id, p]) => ({ id, ...p }),
      ),
    } as LayoutData;
  }
  return data as LayoutData;
}

/** Toggle host attribute `show-grid` on every compare diagram. */
function wireGridToggle(): void {
  if (!document.getElementById("toggle-grid-style")) {
    const style = document.createElement("style");
    style.id = "toggle-grid-style";
    style.textContent = toggleGridCss;
    document.head.appendChild(style);
  }

  let btn = document.getElementById("toggle-grid") as HTMLButtonElement | null;
  if (!btn) {
    btn = document.createElement("button");
    btn.type = "button";
    btn.className = "toggle-grid";
    btn.id = "toggle-grid";
    btn.setAttribute("aria-pressed", "false");
    btn.title = "Show layout track lines";
    btn.textContent = "Grid";
    const actions = document.querySelector(".actions");
    if (actions) {
      actions.appendChild(btn);
    } else {
      const h1 = document.querySelector("h1");
      const bar = document.createElement("div");
      bar.className = "actions";
      bar.appendChild(btn);
      h1?.after(bar);
    }
  }

  const diagrams = () =>
    Array.from(
      document.querySelectorAll<HTMLElement>(
        "#mount-actual kite9-diagram, #mount-expected kite9-diagram",
      ),
    );

  btn.addEventListener("click", () => {
    const on = btn.getAttribute("aria-pressed") !== "true";
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    for (const d of diagrams()) {
      if (on) d.setAttribute("show-grid", "");
      else d.removeAttribute("show-grid");
    }
  });
}

async function loadSourcePanel(sourceUrl: string | undefined): Promise<void> {
  if (!sourceUrl) return;
  const panel = document.getElementById("source-panel");
  const pre = document.getElementById("source-pre");
  if (!panel || !pre) return;
  try {
    const res = await fetch(`${sourceUrl}?format=text`);
    if (!res.ok) throw new Error(String(res.status));
    pre.textContent = await res.text();
    panel.hidden = false;
  } catch {
    panel.hidden = true;
  }
}

function fillLayoutJsonPanel(actualLayout: LayoutData): void {
  const pre = document.getElementById("layout-json-pre");
  if (!pre) return;
  pre.textContent = JSON.stringify(actualLayout, null, 2);
}

export async function bootCompareView(
  actualLayout: LayoutData,
  config: CompareViewConfig,
): Promise<void> {
  fillLayoutJsonPanel(actualLayout);

  const actualRoot = document.querySelector("#mount-actual kite9-diagram");
  if (!actualRoot) throw new Error("No actual <kite9-diagram>");
  actualRoot.setAttribute("mode", "edit");
  bootScene(actualLayout, actualRoot);

  if (config.compareExpected !== false) {
    const expectedRoot = document.querySelector("#mount-expected kite9-diagram");
    const missing = document.getElementById("expected-missing");
    const expectedMount = document.getElementById("mount-expected");
    try {
      const res = await fetch(config.expectedUrl);
      if (!res.ok) throw new Error(String(res.status));
      const expectedLayout = normalizeLayout(await res.json());
      if (!expectedRoot) throw new Error("No expected <kite9-diagram>");
      expectedRoot.setAttribute("mode", "edit");
      bootScene(expectedLayout, expectedRoot);
    } catch {
      if (expectedMount) expectedMount.hidden = true;
      if (missing) missing.hidden = false;
    }
  }

  wireGridToggle();
  await loadSourcePanel(config.sourceUrl);

  const acceptBtn = document.getElementById("accept-next");
  const skipBtn = document.getElementById("skip-next");
  const acceptStatus = document.getElementById("accept-status");

  function navPayload(btn: HTMLButtonElement) {
    return {
      kind: btn.dataset.kind,
      suite: btn.dataset.suite,
      name: btn.dataset.name,
    };
  }

  function showNavError(e: unknown): void {
    if (acceptStatus) {
      acceptStatus.hidden = false;
      acceptStatus.textContent = e instanceof Error ? e.message : String(e);
    }
  }

  async function goNext(
    endpoint: "/api/accept" | "/api/next",
    btn: HTMLButtonElement,
  ): Promise<void> {
    btn.disabled = true;
    if (acceptBtn instanceof HTMLButtonElement) acceptBtn.disabled = true;
    if (skipBtn instanceof HTMLButtonElement) skipBtn.disabled = true;
    if (acceptStatus) {
      acceptStatus.hidden = true;
      acceptStatus.textContent = "";
    }
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(navPayload(btn)),
      });
      const body = (await res.json().catch(() => ({}))) as {
        error?: string;
        nextViewUrl?: string;
      };
      if (!res.ok) {
        throw new Error(
          body.error ||
            res.statusText ||
            (endpoint === "/api/accept" ? "Accept failed" : "Next failed"),
        );
      }
      if (body.nextViewUrl) {
        location.href = body.nextViewUrl;
        return;
      }
      location.href = config.resultsUrl;
    } catch (e) {
      btn.disabled = false;
      if (acceptBtn instanceof HTMLButtonElement) acceptBtn.disabled = false;
      if (skipBtn instanceof HTMLButtonElement) skipBtn.disabled = false;
      showNavError(e);
    }
  }

  if (acceptBtn instanceof HTMLButtonElement) {
    acceptBtn.addEventListener("click", () => {
      void goNext("/api/accept", acceptBtn);
    });
  }
  if (skipBtn instanceof HTMLButtonElement) {
    skipBtn.addEventListener("click", () => {
      void goNext("/api/next", skipBtn);
    });
  }
}
