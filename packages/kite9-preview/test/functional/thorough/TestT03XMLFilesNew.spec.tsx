/**
 * Thorough HTML fixtures (converted from Java Test38XMLFilesNew ADL XML).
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
  "test_t03_01_CantFinishGrouping",
  loadHtml("cant_finish_grouping.html"),
);

checkLayoutHtml("test_t03_02_ADClassDiagram", loadHtml("diagramClassHierarchy.html"));

checkLayoutHtml(
  "test_t03_03_ContainerGoesWrong",
  loadHtml("container_goes_wrong.html"),
);

checkLayoutHtml(
  "test_t03_04_OverlapIssue",
  loadHtml("layout_issue_planarization_diagram.html"),
);

checkLayoutHtml(
  "test_t03_05_DuplicateFieldException",
  loadHtml("duplicate_field_exception.html"),
);

checkLayoutHtml("test_t03_06_EasyCrash", loadHtml("easy_crash.html"));

checkLayoutHtml(
  "test_t03_07_ContainerLayoutProblem",
  loadHtml("container_layout_problem.html"),
);

checkLayoutHtml(
  "test_t03_08_ContainerLayoutProblem2",
  loadHtml("container_layout_problem_2.html"),
);

checkLayoutHtml("test_t03_09_CantRouteEdge5", loadHtml("cant_route_edge_5.html"));

checkLayoutHtml("test_t03_10_CantComplete", loadHtml("cant_complete.html"));

checkLayoutHtml("test_t03_11_SizingLayout", loadHtml("sizing_layout.html"));

checkLayoutHtml(
  "test_t03_12_AlignedMergeInDirectedContainer",
  loadHtml("aligned_merge_in_directed_container.html"),
);

checkLayoutHtml("test_t03_13_TextLineFiasco", loadHtml("text_line_fiasco.html"));

checkLayoutHtml("test_t03_14_StackOverflow", loadHtml("stack_overflow.html"));

checkLayoutHtml("test_t03_15_UnnecessaryBend", loadHtml("unnecessary_bend.html"));

checkLayoutHtml(
  "test_t03_16_AlignedMergeInDirectedContainer2",
  loadHtml("aligned_merge_in_directed_container2.html"),
);

checkLayoutHtml(
  "test_t03_17_NoSuchElementException2",
  loadHtml("no_such_element_exception2.html"),
);

checkLayoutHtml("test_t03_18_OuterFace", loadHtml("outer_face.html"));

checkLayoutHtml("test_t03_19_CantCompleteOrth", loadHtml("cant_complete_orth.html"));

checkLayoutHtml("test_t03_20_LongWayRound", loadHtml("long_way_round.html"));

checkLayoutHtml("test_t03_21_LongLine", loadHtml("long_line.html"));

checkLayoutHtml(
  "test_t03_22_UnnecessaryContradiction",
  loadHtml("unnecessary_contradiction.html"),
);

checkLayoutHtml("test_t03_23_WonkyCompaction", loadHtml("wonky_compaction.html"));

checkLayoutHtml(
  "test_t03_24_AnotherContradiction",
  loadHtml("another_contradiction_issue.html"),
);

checkLayoutHtml("test_t03_25_CantComplete", loadHtml("cant_complete2.html"));

checkLayoutHtml("test_t03_26_SimpleBreak", loadHtml("simple_break.html"));

checkLayoutHtml("test_t03_27_Lopsided", loadHtml("lopsided.html"));

checkLayoutHtml("test_t03_28_UseCaseDrawing", loadHtml("use_case_drawing.html"));

checkLayoutHtml("test_t03_29_NoPointArrow", loadHtml("no_point_arrow.html"));

checkLayoutHtml(
  "test_t03_30_ContainerWrongShape",
  loadHtml("container_wrong_shape.html"),
);

checkLayoutHtml(
  "test_t03_31_ContainerLayoutError",
  loadHtml("container_layout_error.html"),
);

checkLayoutHtml("test_t03_32_NonCenteredKey", loadHtml("NonCenteredKey.html"));

checkLayoutHtml("test_t03_33_KeyError", loadHtml("key_error.html"));
