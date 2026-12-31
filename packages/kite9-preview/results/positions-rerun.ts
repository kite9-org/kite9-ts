/** Client script: rerun a single functional test from the positions view. */

type RerunStatus = {
  kind: string;
  name?: string;
  status: "running" | "passed" | "failed";
  startedAt: string;
  finishedAt?: string;
  exitCode?: number | null;
  logTail: string;
};

const btn = document.getElementById("rerun-test") as HTMLButtonElement | null;
const statusEl = document.getElementById("rerun-status");
if (!btn || !statusEl) {
  throw new Error("positions-rerun: missing #rerun-test / #rerun-status");
}

const kind = btn.dataset.kind ?? "";
const name = btn.dataset.name ?? "";
let pollTimer: number | undefined;
let lastStartedAt: string | undefined;

function showStatus(rerun: RerunStatus | null): void {
  if (!rerun) {
    statusEl.hidden = true;
    statusEl.textContent = "";
    statusEl.removeAttribute("data-state");
    return;
  }
  const label = rerun.name ?? rerun.kind;
  statusEl.hidden = false;
  statusEl.dataset.state = rerun.status;
  if (rerun.status === "running") {
    statusEl.textContent = `Running ${label}…`;
  } else if (rerun.status === "passed") {
    statusEl.textContent = `${label} finished — passed`;
  } else {
    statusEl.textContent = `${label} finished — exit ${rerun.exitCode ?? "?"}`;
  }
}

function stopPoll(): void {
  if (pollTimer != null) {
    window.clearInterval(pollTimer);
    pollTimer = undefined;
  }
}

async function poll(): Promise<void> {
  const res = await fetch("/api/rerun");
  if (!res.ok) return;
  const body = (await res.json()) as { rerun: RerunStatus | null };
  const rerun = body.rerun;
  const ours =
    rerun != null &&
    rerun.kind === kind &&
    rerun.name === name &&
    (lastStartedAt == null || rerun.startedAt === lastStartedAt);

  if (!ours) {
    if (rerun?.status === "running") {
      btn.disabled = true;
      showStatus(rerun);
    }
    return;
  }

  showStatus(rerun);
  if (rerun.status === "running") {
    btn.disabled = true;
    return;
  }

  stopPoll();
  btn.disabled = false;
  if (rerun.startedAt === lastStartedAt) {
    window.location.reload();
  }
}

async function startRerun(): Promise<void> {
  btn.disabled = true;
  showStatus({
    kind,
    name,
    status: "running",
    startedAt: new Date().toISOString(),
    logTail: "",
  });
  try {
    const res = await fetch("/api/rerun", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, name }),
    });
    const body = (await res.json().catch(() => ({}))) as {
      error?: string;
      rerun?: RerunStatus;
    };
    if (!res.ok || body.error || !body.rerun) {
      throw new Error(body.error || res.statusText || "Rerun failed");
    }
    lastStartedAt = body.rerun.startedAt;
    showStatus(body.rerun);
    stopPoll();
    pollTimer = window.setInterval(() => {
      void poll();
    }, 1500);
  } catch (e) {
    btn.disabled = false;
    showStatus(null);
    alert(e instanceof Error ? e.message : String(e));
  }
}

btn.addEventListener("click", () => {
  void startRerun();
});

void poll();
