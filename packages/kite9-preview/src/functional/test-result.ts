/** Per-run metadata written next to functional-test artifacts. */

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

export type TestResultStatus = "passed" | "failed";

export type PerformanceMetrics = {
  totalMs: number;
  connecteds?: number;
  connections?: number;
  stages?: Record<string, number>;
};

export type TestResultMeta = {
  kind: string;
  suite: string;
  name: string;
  status: TestResultStatus;
  at: string;
  error?: string;
  href: string;
  metrics?: PerformanceMetrics;
  compareExpected?: boolean;
};

export function writeTestResult(
  dir: string,
  kind: string,
  suite: string,
  name: string,
  status: TestResultStatus,
  error?: string,
  options: Pick<TestResultMeta, "metrics" | "compareExpected"> = {},
): TestResultMeta {
  mkdirSync(dir, { recursive: true });
  const { metrics, compareExpected } = options;
  const meta: TestResultMeta = {
    kind,
    suite,
    name,
    status,
    at: new Date().toISOString(),
    href: `./${name}.html`,
    ...(error ? { error } : {}),
    ...(metrics ? { metrics } : {}),
    ...(compareExpected ? { compareExpected } : {}),
  };
  writeFileSync(
    path.join(dir, "result.json"),
    `${JSON.stringify(meta, null, 2)}\n`,
    "utf8",
  );
  return meta;
}
