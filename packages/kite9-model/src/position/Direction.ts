import {
  Direction,
  isHorizontalDirection,
} from "@kite9/css";
import { Dimension } from "../common.js";
import { Turn, turnValue } from "./Turn.js";

export { Direction };
export {
  rotateAntiClockwise,
  rotateClockwise,
  reverseDirection,
  isHorizontalDirection,
  isVerticalDirection,
} from "@kite9/css";

const CLOCKWISE: ReadonlyArray<Direction> = [
  Direction.UP,
  Direction.RIGHT,
  Direction.DOWN,
  Direction.LEFT,
];

/** Model-only: needs {@link Turn}. */
export function getDirectionChange(from: Direction, to: Direction): Turn {
  const fi = CLOCKWISE.indexOf(from);
  const ti = CLOCKWISE.indexOf(to);
  const delta = (((ti - fi) % 4) + 4) % 4;
  switch (delta) {
    case 0:
      return Turn.STRAIGHT;
    case 1:
      return Turn.RIGHT;
    case 2:
      return Turn.BACK;
    default:
      return Turn.LEFT;
  }
}

/** Model-only: needs {@link Dimension}. */
export function getDimensionForDirection(d: Direction): Dimension {
  return isHorizontalDirection(d) ? Dimension.H : Dimension.V;
}

/** Model-only: needs {@link Dimension}. */
export function getDirectionForAxis(
  d: Dimension,
  increasing: boolean,
): Direction {
  if (d === Dimension.H) {
    return increasing ? Direction.RIGHT : Direction.LEFT;
  }
  return increasing ? Direction.DOWN : Direction.UP;
}

/** Model-only: needs {@link Turn}. */
export function directionTurnCost(from: Direction, to: Direction): number {
  return Math.abs(turnValue(getDirectionChange(from, to)));
}
