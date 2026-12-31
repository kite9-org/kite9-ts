import { checkLayout } from "../helpers/check-layout.js";
import { link } from "../helpers/link.js";

// Java additionally asserts via mustContradict() that the crossing link is
// contradicting; so contradictions are allowed here. Link rank -1000 is not
// expressible in the JSX helper.
checkLayout(
  "test_c05_01_LeavingOnly",
  <kite9-diagram id="dia">
    <kite9-glyph id="a" label="a" />
    <kite9-glyph id="b" label="b" />
    <kite9-container id="c" style="--kite9-traversal: leaving">
      <kite9-glyph id="inner" label="inner" />
    </kite9-container>
    <kite9-glyph id="d" label="d" />
    <kite9-glyph id="e" label="e" />
    {/* creating an 'S' shape */}
    {link("l1", "a", "b", { drawDirection: "right" })}
    {link("l2", "b", "c", { drawDirection: "down" })}
    {link("l3", "c", "d", { drawDirection: "down" })}
    {link("l4", "d", "e", { drawDirection: "right" })}
    {link("l5", "inner", "e")}
    {/* tricky bit, crossing the 'S' like a dollar sign - won't be allowed here */}
    {link("l6", "a", "e", { drawDirection: "down", contradicting: true })}
  </kite9-diagram>,
  { checks: { checkNoContradictions: false } },
);
