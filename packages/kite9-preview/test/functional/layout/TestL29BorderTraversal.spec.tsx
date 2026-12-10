/**
 * Border traversal rules on containers.
 * old→new: Test53BorderTraversal → test_l29_01
 */
import { checkLayout } from "../helpers/check-layout.js";
import { link } from "../helpers/link.js";

// Java checkEverythingStraight / checkNoHops → false (the defaults).

// Java additionally asserts via mustTurn() that the g2→six link turns;
// that post-layout assertion is not ported.
checkLayout(
  "test_l29_01_MustLeaveTop",
  <kite9-diagram id="diagram" layout="RIGHT">
    <kite9-glyph id="one" label="one" />
    <kite9-container id="five" style="--kite9-traversal-top: always">
      <kite9-glyph id="six" label="six" />
    </kite9-container>
    <kite9-glyph id="two" label="two" />
    <kite9-glyph id="three" label="three" />
    {link("l1", "two", "six")}
  </kite9-diagram>,
);
