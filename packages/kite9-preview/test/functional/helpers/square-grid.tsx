import type { ComponentChild } from "preact";

export const GRID_2X2 = "--kite9-grid-columns: 2; --kite9-grid-rows: 2";

/** Java `createSquareGridContext`: four cells holding the given glyph ids. */
function squareCells(
  g1: ComponentChild,
  g2: ComponentChild,
  g3: ComponentChild,
  g4: ComponentChild,
): ComponentChild {
  return (
    <>
      <kite9-container id="tl" style="--kite9-occupies: 0 0">
        {g1}
      </kite9-container>
      <kite9-container id="tr" style="--kite9-occupies: 1 0">
        {g2}
      </kite9-container>
      <kite9-container id="bl" style="--kite9-occupies: 0 1">
        {g3}
      </kite9-container>
      <kite9-container id="br" style="--kite9-occupies: 1 1">
        {g4}
      </kite9-container>
    </>
  );
}

export const g = (id: string, label = id): ComponentChild => (
  <kite9-glyph id={id} label={label} />
);

const one = () => g("one");
const two = () => g("two");
const three = () => g("three");
const four = () => g("four");

/** `outer` 2×2 grid of the four standard cells. */
export function squareGrid(): ComponentChild {
  return (
    <kite9-container id="outer" layout="GRID" style={GRID_2X2}>
      {squareCells(one(), two(), three(), four())}
    </kite9-container>
  );
}
