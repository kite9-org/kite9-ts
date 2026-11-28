/** Browser boot for functional compare views (actual vs expected). */

import type { LayoutData } from "@kite9/model";

export type CompareViewConfig = {
  expectedUrl: string;
  resultsUrl: string;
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

export async function bootCompareView(
  actualLayout: LayoutData,
  config: CompareViewConfig,
): Promise<void> {
  // Resolved by Vite in the preview / functional harness (not a package dep).
  const { bootScene } = await import("@kite9/preview");

  const actualRoot = document.querySelector("#mount-actual kite9-diagram");
  if (!actualRoot) throw new Error("No actual <kite9-diagram>");
  actualRoot.setAttribute("mode", "edit");
  bootScene(actualLayout, actualRoot);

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

  const acceptBtn = document.getElementById("accept-next");
  const acceptStatus = document.getElementById("accept-status");
  if (!(acceptBtn instanceof HTMLButtonElement)) return;

  acceptBtn.addEventListener("click", async () => {
    acceptBtn.disabled = true;
    if (acceptStatus) {
      acceptStatus.hidden = true;
      acceptStatus.textContent = "";
    }
    try {
      const res = await fetch("/api/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: acceptBtn.dataset.kind,
          suite: acceptBtn.dataset.suite,
          name: acceptBtn.dataset.name,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        error?: string;
        nextViewUrl?: string;
      };
      if (!res.ok) {
        throw new Error(body.error || res.statusText || "Accept failed");
      }
      if (body.nextViewUrl) {
        location.href = body.nextViewUrl;
        return;
      }
      location.href = config.resultsUrl;
    } catch (e) {
      acceptBtn.disabled = false;
      if (acceptStatus) {
        acceptStatus.hidden = false;
        acceptStatus.textContent =
          e instanceof Error ? e.message : String(e);
      }
    }
  });
}
