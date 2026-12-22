import { readFileSync } from "node:fs";
import { checkLayoutHtml } from "../helpers/check-layout.js";

export function checkFixture(testName: string): void {
  const fixture = new URL(`./fixtures/${testName}.html`, import.meta.url);
  checkLayoutHtml(testName, readFileSync(fixture, "utf8"));
}
