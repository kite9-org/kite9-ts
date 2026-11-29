import { defineConfig } from "@playwright/test";

/**
 * Former `@kite9/layout` functional suites, hosted here because the paint
 * pipeline needs `@kite9/grid` + `@kite9/routes` (downstream of layout).
 *
 * - display + layout → CI / `pnpm test:functional`
 * - thorough + performance → local-only scripts
 */
export default defineConfig({
  testDir: "./test/functional",
  testMatch: "**/*.spec.tsx",
  timeout: 60_000,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: "http://127.0.0.1:5179",
    trace: "on-first-retry",
  },
  webServer: {
    command: "pnpm exec vite --config vite.functional.config.ts",
    url: "http://127.0.0.1:5179/functional",
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
  projects: [
    { name: "display", testMatch: "display/**/*.spec.tsx" },
    { name: "layout", testMatch: "layout/**/*.spec.tsx" },
    { name: "thorough", testMatch: "thorough/**/*.spec.tsx" },
    {
      name: "performance",
      testMatch: "performance/**/*.spec.tsx",
      timeout: 180_000,
    },
  ],
});
