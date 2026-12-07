import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin, type UserConfig } from "vite";

const previewRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const packagesRoot = path.resolve(previewRoot, "..");

const BOOT_VIRTUAL = "/__kite9_functional_boot.ts";
const HARNESS_HTML = readFileSync(new URL("./harness.html", import.meta.url), "utf8");

function functionalHarnessPlugin(bootEntry: string): Plugin {
  return {
    name: "kite9-functional-harness",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url?.split("?")[0];
        if (url === "/functional" || url === "/functional/") {
          res.setHeader("Content-Type", "text/html; charset=utf-8");
          res.end(HARNESS_HTML);
          return;
        }
        next();
      });
    },
    resolveId(id) {
      if (id === BOOT_VIRTUAL) return bootEntry;
      return null;
    },
  };
}

export type FunctionalViteOptions = {
  packageRoot: string;
  bootEntry: string;
  port: number;
  extraAlias?: Array<{ find: string; replacement: string }>;
};

/** Shared Vite config for Playwright functional harness pages. */
export function createFunctionalViteConfig(
  options: FunctionalViteOptions,
): UserConfig {
  const { packageRoot, bootEntry, port, extraAlias = [] } = options;

  return defineConfig({
    root: packageRoot,
    publicDir: false,
    appType: "mpa",
    esbuild: {
      jsx: "automatic",
      jsxImportSource: "preact",
    },
    server: {
      host: "127.0.0.1",
      port,
      strictPort: true,
    },
    optimizeDeps: { entries: [path.relative(packageRoot, bootEntry)] },
    plugins: [functionalHarnessPlugin(bootEntry)],
    resolve: {
      alias: [
        {
          find: "@kite9/test-template",
          replacement: path.resolve(packagesRoot, "kite9-test-template/src/index.ts"),
        },
        {
          find: "@kite9/preview",
          replacement: path.resolve(previewRoot, "src/index.ts"),
        },
        {
          find: "@kite9/ui",
          replacement: path.resolve(packagesRoot, "kite9-ui/src/index.ts"),
        },
        {
          find: "@kite9/command",
          replacement: path.resolve(packagesRoot, "kite9-command/src/index.ts"),
        },
        {
          find: "@kite9/templating",
          replacement: path.resolve(
            packagesRoot,
            "kite9-templating/src/index.ts",
          ),
        },
        {
          find: "@kite9/model",
          replacement: path.resolve(packagesRoot, "kite9-model/src/index.ts"),
        },
        {
          find: "@kite9/css",
          replacement: path.resolve(packagesRoot, "kite9-css/src/index.ts"),
        },
        ...extraAlias,
      ],
    },
  });
}
