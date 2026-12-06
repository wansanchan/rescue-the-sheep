import { DELTA, type Cell, type Dir, type Obstacle, type Sheep } from "./types";

export interface LeaveQuery {
  sheep: Sheep;
  flock: readonly Sheep[];
  obstacles: readonly Obstacle[];
  width: number;
  height: number;
}

/**
 * A sheep may leave only when every cell from the next square through the
 * board edge, along its facing, is empty of sheep and obstacles.
 * A sheep already facing off the board has an empty ray and may leave.
 */
export function canLeave(query: LeaveQuery): boolean {
  return firstBlocker(query) === null;
}

/** First sheep or obstacle on the exit ray, or null when the ray is clear. */
export function firstBlocker(query: LeaveQuery): Cell | null {
  const { sheep, flock, obstacles, width, height } = query;
  const { dr, dc } = DELTA[sheep.dir];
  let r = sheep.r + dr;
  let c = sheep.c + dc;
  const sheepAt = new Set(flock.filter((other) => other.id !== sheep.id).map((other) => `${other.r},${other.c}`));
  const rocks = new Set(obstacles.map((obstacle) => `${obstacle.r},${obstacle.c}`));
  while (r >= 0 && c >= 0 && r < height && c < width) {
    const key = `${r},${c}`;
    if (sheepAt.has(key) || rocks.has(key)) {
      return { r, c };
    }
    r += dr;
    c += dc;
  }
  return null;
}

export function anyoneCanLeave(
  flock: readonly Sheep[],
  obstacles: readonly Obstacle[],
  width: number,
  height: number,
): boolean {
  return flock.some((sheep) => canLeave({ sheep, flock, obstacles, width, height }));
}

export function showRotateButton(maxRotates: number, rotatesLeft: number): boolean {
  return maxRotates > 0 && rotatesLeft > 0;
}

/** Stuck modal: sheep remain, nobody can leave, and no rotates are left. */
export function isStuck(input: {
  flock: readonly Sheep[];
  obstacles: readonly Obstacle[];
  width: number;
  height: number;
  rotatesLeft: number;
}): boolean {
  return (
    input.flock.length > 0 &&
    input.rotatesLeft <= 0 &&
    !anyoneCanLeave(input.flock, input.obstacles, input.width, input.height)
  );
}

/** Soft hint only. Do not open the stuck modal while rotates remain. */
export function suggestRotate(input: {
  flock: readonly Sheep[];
  obstacles: readonly Obstacle[];
  width: number;
  height: number;
  rotatesLeft: number;
}): boolean {
  return (
    input.flock.length > 0 &&
    input.rotatesLeft > 0 &&
    !anyoneCanLeave(input.flock, input.obstacles, input.width, input.height)
  );
}

export function isWin(flock: readonly Sheep[]): boolean {
  return flock.length === 0;
}

export function clockwise(dir: Dir): Dir {
  if (dir === "U") return "R";
  if (dir === "R") return "D";
  if (dir === "D") return "L";
  return "U";
}
