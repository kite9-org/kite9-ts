import { defineConfig } from "@playwright/test";

/**
 * Functional suites hosted here with the layout + routes paint pipeline.
 *
 * `test:functional` in package.json selects the CI tests.
 * `test:functional:all` runs every project.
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
    { name: "contradictions", testMatch: "contradictions/**/*.spec.tsx" },
    { name: "directed", testMatch: "directed/**/*.spec.tsx" },
    { name: "prioritisation", testMatch: "prioritisation/**/*.spec.tsx" },
    { name: "grid", testMatch: "grid/**/*.spec.tsx" },
    { name: "routes", testMatch: "routes/**/*.spec.tsx" },
    { name: "thorough", testMatch: "thorough/**/*.spec.tsx" },
    {
      name: "performance",
      testMatch: "performance/**/*.spec.tsx",
      timeout: 180_000,
    },
  ],
});
