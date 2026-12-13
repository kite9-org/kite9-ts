import { checkLayout } from "../helpers/check-layout.js";

checkLayout(
  "test_c03_01_TwoGlyphsTwoArrows",
  <kite9-diagram id="The Diagram" layout="HORIZONTAL">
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
  { compareExpected: true },
);
