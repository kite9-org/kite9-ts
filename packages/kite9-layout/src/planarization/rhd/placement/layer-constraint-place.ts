/**
 * Re-exports layer helpers. Placement is driven by {@link LayerPlacementContext}
 * inside rhd/layout (MostNetworkedFirst queue), not DFS here.
 */

export {
  bucketsToLeafLayers,
  collectLeaves,
  constrainSides,
  densifyOrder,
  type LayerPos,
  type LayerPlacementResult as LayerConstraintPlaceResult,
} from "../layout/LayerPlacementContext.js";
