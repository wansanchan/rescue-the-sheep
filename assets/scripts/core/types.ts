/** Four cardinal directions. Clockwise order is U → R → D → L → U. */
export type Dir = "U" | "D" | "L" | "R";

export interface Sheep {
  id: string;
  r: number;
  c: number;
  dir: Dir;
}

export interface Obstacle {
  r: number;
  c: number;
  /** Presentation only. Gameplay treats every obstacle as solid. */
  kind?: "rock" | "hay";
}

export interface LevelDef {
  id: number;
  width: number;
  height: number;
  sheep: Sheep[];
  obstacles: Obstacle[];
  tutorial: boolean;
  rotateTutorial: boolean;
  maxRotates: number;
  peel: string;
  note?: string;
}

export interface LevelPack {
  levels: LevelDef[];
}

export const CAPS = {
  maxWidth: 9,
  maxHeight: 9,
  maxSheep: 30,
} as const;

export const DIRS: readonly Dir[] = ["U", "R", "D", "L"];

export const CLOCKWISE: Record<Dir, Dir> = {
  U: "R",
  R: "D",
  D: "L",
  L: "U",
};

export const DELTA: Record<Dir, { dr: number; dc: number }> = {
  U: { dr: -1, dc: 0 },
  D: { dr: 1, dc: 0 },
  L: { dr: 0, dc: -1 },
  R: { dr: 0, dc: 1 },
};

export interface Cell {
  r: number;
  c: number;
}

export type LevelErrorCode =
  | "pack"
  | "size"
  | "sheep-cap"
  | "bounds"
  | "overlap"
  | "dir"
  | "rotates"
  | "id"
  | "flags";

export class LevelError extends Error {
  readonly code: LevelErrorCode;

  constructor(code: LevelErrorCode, message: string) {
    super(message);
    this.name = "LevelError";
    this.code = code;
  }
}
