/**
 * Thorough HTML fixtures (converted from Java Test37XMLFiles ADL XML).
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

checkLayoutHtml("test_t02_01_LibraryExample", loadHtml("library1.html"));

checkLayoutHtml("test_t02_02_OverlapExample", loadHtml("overlap.html"));

checkLayoutHtml("test_t02_03_Approaches1", loadHtml("approaches1.html"));

checkLayoutHtml("test_t02_04_Approaches2", loadHtml("approaches2.html"));

checkLayoutHtml("test_t02_05_Approaches3", loadHtml("approaches3.html"));

checkLayoutHtml("test_t02_06_InAndOut", loadHtml("in_and_out.html"));

checkLayoutHtml("test_t02_07_ServerError1", loadHtml("server_error1.html"));

checkLayoutHtml("test_t02_08_Wonky", loadHtml("wonky.html"));

checkLayoutHtml("test_t02_09_SlackOptimisationFailure", loadHtml("so_failure.html"));

checkLayoutHtml("test_t02_10_NudgeFailure", loadHtml("nudge_fail.html"));

checkLayoutHtml("test_t02_11_Sizings", loadHtml("sizings.html"));

checkLayoutHtml("test_t02_12_GlyphTooBig", loadHtml("glyph_too_big.html"));

checkLayoutHtml(
  "test_t02_13_PlanarizationDependencyGraph",
  loadHtml("planarizationDependencyGraph.html"),
);

checkLayoutHtml("test_t02_14_EdgeRouteProblem", loadHtml("edge_route_problem.html"));

checkLayoutHtml("test_t02_15_WonkyRectangularization", loadHtml("wonky_rect.html"));

checkLayoutHtml("test_t02_16_CantRouteEdge", loadHtml("cant_route_edge.html"));

checkLayoutHtml(
  "test_t02_17_ExcessBendIntroduced",
  loadHtml("excess_bend_introduced.html"),
);

checkLayoutHtml("test_t02_18_LongLines", loadHtml("long_lines.html"));

checkLayoutHtml("test_t02_19_SSPError", loadHtml("ssp_error.html"));

checkLayoutHtml(
  "test_t02_20_WiggleDistanceNotEqual",
  loadHtml("wiggle_distance_not_equal.html"),
);

checkLayoutHtml(
  "test_t02_21_SubContainersIssue",
  loadHtml("sub_containers_issue.html"),
);

checkLayoutHtml("test_t02_22_SitingVertex", loadHtml("siting_vertex.html"));

checkLayoutHtml("test_t02_23_CantRouteEdge2", loadHtml("cant_route_edge_2.html"));

checkLayoutHtml("test_t02_24_CantRouteEdge3", loadHtml("cant_route_edge_3.html"));

checkLayoutHtml("test_t02_25_CantRouteEdge4", loadHtml("cant_route_edge_4.html"));

checkLayoutHtml("test_t02_26_WrongDirection", loadHtml("wrong_direction.html"));

checkLayoutHtml("test_t02_27_WrongDirection2", loadHtml("wrong_direction_2.html"));

checkLayoutHtml(
  "test_t02_28_DirectionalConstraintsIssue",
  loadHtml("directional_constraints_issue.html"),
);

checkLayoutHtml(
  "test_t02_29_BrokenContainerFlow",
  loadHtml("broken_container_flow.html"),
);

checkLayoutHtml("test_t02_30_MisplacedGlyph", loadHtml("misplaced_glyph.html"));

checkLayoutHtml(
  "test_t02_31_NoFurtherPathPositionRouter",
  loadHtml("no_further_path_position_router.html"),
);

checkLayoutHtml("test_t02_32_BrokenDartFace", loadHtml("broken_dart_face.html"));

checkLayoutHtml("test_t02_33_BadSpacing_2", loadHtml("bad_spacing_2.html"));

checkLayoutHtml("test_t02_34_BadSpacing", loadHtml("bad_spacing.html"));

checkLayoutHtml(
  "test_t02_35_ADLClassHierarchyLayouts",
  loadHtml("ADLClassHierarchyLayouts.html"),
);
