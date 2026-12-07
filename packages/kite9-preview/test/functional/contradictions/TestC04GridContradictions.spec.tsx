import { checkLayout } from "../helpers/check-layout.js";
import { link } from "../helpers/link.js";
import { g, squareGrid } from "../helpers/square-grid.js";

const contradicting = { checks: { checkNoContradictions: false } };

checkLayout(
  "test_c04_01_IllegalDirectedConnections",
  <kite9-diagram id="diagram">
    {squareGrid()}
    {link("l1", "one", "three", { drawDirection: "right", contradicting: true })}
  </kite9-diagram>,
  contradicting,
);

checkLayout(
  "test_c04_02_IllegalDirectedConnections2",
  <kite9-diagram id="diagram">
    {squareGrid()}
    {link("l1", "two", "three", { drawDirection: "right", contradicting: true })}
  </kite9-diagram>,
  contradicting,
);

checkLayout(
  "test_c04_03_ContainerConnectionOutsideDirectedFacing",
  <kite9-diagram id="diagram">
    {squareGrid()}
    {g("five")}
    {link("l1", "four", "five", { drawDirection: "right", contradicting: true })}
  </kite9-diagram>,
  contradicting,
);

checkLayout(
  "test_c04_04_ContainerConnectionOutsideDirectedThroughContainer",
  <kite9-diagram id="diagram">
    {squareGrid()}
    {g("five")}
    {link("l1", "one", "five", { drawDirection: "right", contradicting: true })}
  </kite9-diagram>,
  contradicting,
);

checkLayout(
  "test_c04_05_InternalConnectionContradiction1",
  <kite9-diagram id="diagram">
    {squareGrid()}
    {g("five")}
    {link("l1", "one", "two", { drawDirection: "left", contradicting: true })}
  </kite9-diagram>,
  contradicting,
);

checkLayout(
  "test_c04_06_InternalConnectionContradiction2",
  <kite9-diagram id="diagram">
    {squareGrid()}
    {g("five")}
    {link("l1", "one", "four", { drawDirection: "down", contradicting: true })}
  </kite9-diagram>,
  contradicting,
);
