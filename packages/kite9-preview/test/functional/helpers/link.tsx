/** Tiny JSX helpers for functional link fixtures. */

import type { ComponentChild } from "preact";

/** Java `Link.LINK_TEST` markers (`TurnLink` / `HopLink` / `ContradictingLink`). */
export type LinkTest = "turn" | "hop" | "contradicting";

export function link(
  id: string,
  from: string,
  to: string,
  opts: {
    drawDirection?: string;
    fromDecoration?: string;
    toDecoration?: string;
    fromLabel?: string;
    toLabel?: string;
    contradicting?: boolean;
    linkTest?: LinkTest;
  } = {},
): ComponentChild {
  const fromDec = opts.fromDecoration;
  const toDec = opts.toDecoration;
  const hasFromDec = fromDec != null && fromDec.toUpperCase() !== "NONE";
  const hasToDec = toDec != null && toDec.toUpperCase() !== "NONE";
  const linkTest =
    opts.linkTest ?? (opts.contradicting ? "contradicting" : undefined);
  return (
    <kite9-link
      id={id}
      drawDirection={opts.drawDirection}
      contradicting={opts.contradicting || linkTest === "contradicting"}
      link-test={linkTest}
    >
      <from reference={from} />
      <to reference={to} />
      {opts.fromLabel ? (
        <kite9-from-label id={`${id}-fl`}>
          <text>{opts.fromLabel}</text>
        </kite9-from-label>
      ) : null}
      {opts.toLabel ? (
        <kite9-to-label id={`${id}-tl`}>
          <text>{opts.toLabel}</text>
        </kite9-to-label>
      ) : null}
      {hasFromDec ? <fromDecoration>{fromDec}</fromDecoration> : null}
      {hasToDec ? <toDecoration>{toDec}</toDecoration> : null}
    </kite9-link>
  );
}
