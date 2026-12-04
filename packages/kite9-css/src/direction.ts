import { Direction } from "./enums.js";

const CLOCKWISE: ReadonlyArray<Direction> = [
  Direction.UP,
  Direction.RIGHT,
  Direction.DOWN,
  Direction.LEFT,
];

export function rotateAntiClockwise(d: Direction): Direction {
  const i = CLOCKWISE.indexOf(d);
  return CLOCKWISE[(i + 3) % 4]!;
}

export function rotateClockwise(d: Direction): Direction {
  const i = CLOCKWISE.indexOf(d);
  return CLOCKWISE[(i + 1) % 4]!;
}

export function reverseDirection(d: Direction | null): Direction | null {
  if (d == null) return null;
  switch (d) {
    case Direction.UP:
      return Direction.DOWN;
    case Direction.DOWN:
      return Direction.UP;
    case Direction.LEFT:
      return Direction.RIGHT;
    case Direction.RIGHT:
      return Direction.LEFT;
  }
}

export function isHorizontalDirection(d: Direction): boolean {
  return d === Direction.LEFT || d === Direction.RIGHT;
}

export function isVerticalDirection(d: Direction): boolean {
  return d === Direction.UP || d === Direction.DOWN;
}
