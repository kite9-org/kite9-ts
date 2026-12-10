import path from "node:path";
import { fileURLToPath } from "node:url";
import { createFunctionalViteConfig } from "./src/functional/create-functional-vite-config.js";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const packages = path.resolve(rootDir, "..");

export default createFunctionalViteConfig({
  packageRoot: rootDir,
  bootEntry: path.resolve(rootDir, "test/functional/boot.ts"),
  port: 5179,
  extraAlias: [
    {
      find: "@kite9/preview",
      replacement: path.resolve(rootDir, "src/index.ts"),
    },
    {
      find: "@kite9/routes",
      replacement: path.resolve(packages, "kite9-routes/src/index.ts"),
    },
    {
      find: "@kite9/size",
      replacement: path.resolve(packages, "kite9-size/src/index.ts"),
    },
    {
      find: "@kite9/layout",
      replacement: path.resolve(packages, "kite9-layout/src/index.ts"),
    },
  ],
});
