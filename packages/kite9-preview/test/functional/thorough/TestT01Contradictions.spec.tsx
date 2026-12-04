/**
 * Thorough HTML fixtures (converted from Java Test33Contradictions ADL XML).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkLayoutHtml } from "../helpers/check-layout.js";

const fixturesDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "fixtures",
);

function loadHtml(name: string): string {
  return readFileSync(path.join(fixturesDir, name), "utf8");
}

checkLayoutHtml(
  "test_t01_01_TooManyContradictions",
  loadHtml("too_many_contradictions.html"),
);

checkLayoutHtml("test_t01_02_BadRequest", loadHtml("badrequest.html"));

checkLayoutHtml("test_t01_03_BretsError", loadHtml("brets_error.html"));

checkLayoutHtml("test_t01_04_BentContainer", loadHtml("bent_container.html"));

checkLayoutHtml("test_t01_05_30KElements", loadHtml("30k.html"));

checkLayoutHtml("test_t01_06_ADLHierarchy", loadHtml("ADLClassHierarchy.html"));

checkLayoutHtml(
  "test_t01_07_ADLHierarchyNoBorder",
  loadHtml("ADLClassHierarchyNoBorder.html"),
);

checkLayoutHtml(
  "test_t01_08_ADLHierarchyStrictNoBorder",
  loadHtml("ContradictingADLClassHierarchyNoBorder.html"),
);

checkLayoutHtml("test_t01_09_LayoutDirection", loadHtml("layout_direction.html"));

checkLayoutHtml(
  "test_t01_10_CouldntEstablishDirection",
  loadHtml("couldnt_establish_direction.html"),
);
