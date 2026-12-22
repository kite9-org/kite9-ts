/**
 * Contradiction HTML fixtures converted from Java ADL regression tests.
 */
import { test } from "@playwright/test";
import { checkFixture } from "./check-fixture.js";

test.describe("Imported diagram regressions", { tag: "@local" }, () => {
  checkFixture("test_c02_01_TooManyContradictions");
  checkFixture("test_c02_02_BadRequest");
  checkFixture("test_c02_03_BretsError");
  checkFixture("test_c02_04_BentContainer");
  checkFixture("test_c02_05_30KElements");
  checkFixture("test_c02_06_ADLHierarchy");
  checkFixture("test_c02_07_ADLHierarchyNoBorder");
  checkFixture("test_c02_08_ADLHierarchyStrictNoBorder");
  checkFixture("test_c02_09_LayoutDirection");
  checkFixture("test_c02_10_CouldntEstablishDirection");
  checkFixture("test_c02_11_UnnecessaryContradiction");
  checkFixture("test_c02_12_AnotherContradiction");
  checkFixture("test_c02_13_UnnecessaryContradiction46_2");
});
