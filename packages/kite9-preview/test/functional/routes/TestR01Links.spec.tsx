/**
 * Links via arrow hubs — ported from layout display Test02Links.
 */
import { checkLayout } from "./helpers.ts";

checkLayout(
  "test_r01_01_TwoGlyphsArrow",
  <kite9-diagram id="The Diagram">
    <kite9-glyph id="one" label="One" />
    <kite9-arrow id="meets" label="meets" />
    <kite9-glyph id="two" label="Two" />
    <kite9-link id="l1">
      <from reference="meets" />
      <to reference="one" />
      <fromDecoration>NONE</fromDecoration>
      <toDecoration>NONE</toDecoration>
    </kite9-link>
    <kite9-link id="l2">
      <from reference="meets" />
      <to reference="two" />
      <fromDecoration>NONE</fromDecoration>
      <toDecoration>NONE</toDecoration>
    </kite9-link>
  </kite9-diagram>,
);

checkLayout(
  "test_r01_02_TwoGlyphsHeadedArrow",
  <kite9-diagram id="The Diagram">
    <kite9-glyph id="one" label="One" />
    <kite9-glyph id="two" label="Two" />
    <kite9-arrow id="meets" label="meets" />
    <kite9-link id="l1">
      <from reference="meets" />
      <to reference="one" />
      <fromDecoration>NONE</fromDecoration>
      <toDecoration>NONE</toDecoration>
    </kite9-link>
    <kite9-link id="l2">
      <from reference="meets" />
      <to reference="two" />
      <fromDecoration>NONE</fromDecoration>
      <toDecoration>ARROW</toDecoration>
    </kite9-link>
  </kite9-diagram>,
);

checkLayout(
  "test_r01_03_TwoGlyphsTwoArrows",
  <kite9-diagram id="The Diagram" layout="right">
    <kite9-glyph id="One" label="One" />
    <kite9-glyph id="Two" label="Two" />
    <kite9-arrow id="meets" label="meets" />
    <kite9-arrow id="eats" label="eats" />
    <kite9-link id="l1" drawDirection="left">
      <from reference="meets" />
      <to reference="One" />
      <fromDecoration>NONE</fromDecoration>
      <toDecoration>NONE</toDecoration>
    </kite9-link>
    <kite9-link id="l2">
      <from reference="meets" />
      <to reference="Two" />
      <fromDecoration>NONE</fromDecoration>
      <toDecoration>NONE</toDecoration>
    </kite9-link>
    <kite9-link id="l3" drawDirection="up" contradicting>
      <from reference="eats" />
      <to reference="One" />
      <fromDecoration>NONE</fromDecoration>
      <toDecoration>NONE</toDecoration>
    </kite9-link>
    <kite9-link id="l4" drawDirection="down" contradicting>
      <from reference="eats" />
      <to reference="Two" />
      <fromDecoration>NONE</fromDecoration>
      <toDecoration>NONE</toDecoration>
    </kite9-link>
  </kite9-diagram>,
);

checkLayout(
  "test_r01_04_ThreeGlyphsTwoArrows",
  <kite9-diagram id="The Diagram">
    <kite9-glyph id="one" label="One" />
    <kite9-glyph id="two" label="Two" />
    <kite9-glyph id="three" label="Three" />
    <kite9-arrow id="meets" label="meets" />
    <kite9-arrow id="eats" label="eats" />
    <kite9-link id="l1">
      <from reference="meets" />
      <to reference="one" />
      <fromDecoration>NONE</fromDecoration>
      <toDecoration>NONE</toDecoration>
    </kite9-link>
    <kite9-link id="l2">
      <from reference="meets" />
      <to reference="two" />
      <fromDecoration>NONE</fromDecoration>
      <toDecoration>NONE</toDecoration>
    </kite9-link>
    <kite9-link id="l3">
      <from reference="eats" />
      <to reference="three" />
      <fromDecoration>NONE</fromDecoration>
      <toDecoration>NONE</toDecoration>
    </kite9-link>
    <kite9-link id="l4">
      <from reference="eats" />
      <to reference="two" />
      <fromDecoration>NONE</fromDecoration>
      <toDecoration>NONE</toDecoration>
    </kite9-link>
  </kite9-diagram>,
);

checkLayout(
  "test_r01_05_OneGlyphOneArrowSixLinks",
  <kite9-diagram id="The Diagram">
    <kite9-glyph id="one" label="One" />
    <kite9-arrow id="meets" label="meets" />
    {["tl1", "tl2", "tl3", "tl4", "tl5", "tl6"].map((id) => (
      <kite9-link id={id}>
        <from reference="meets" />
        <to reference="one" />
        <fromDecoration>NONE</fromDecoration>
        <toDecoration>NONE</toDecoration>
      </kite9-link>
    ))}
  </kite9-diagram>,
);

checkLayout(
  "test_r01_06_OneGlyphOneArrowThreeLinks",
  <kite9-diagram id="The Diagram">
    <kite9-glyph id="one" label="One" />
    <kite9-arrow id="meets" label="meets" />
    {["tl1", "tl2", "tl3"].map((id) => (
      <kite9-link id={id}>
        <from reference="meets" />
        <to reference="one" />
        <fromDecoration>NONE</fromDecoration>
        <toDecoration>NONE</toDecoration>
      </kite9-link>
    ))}
  </kite9-diagram>,
);
