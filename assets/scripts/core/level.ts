import {
  CAPS,
  DIRS,
  LevelError,
  type Dir,
  type LevelDef,
  type LevelPack,
  type Obstacle,
  type Sheep,
} from "./types";

function isDir(value: unknown): value is Dir {
  return typeof value === "string" && (DIRS as readonly string[]).includes(value);
}

function reqInt(value: unknown, code: "bounds" | "rotates" | "size", label: string): number {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    throw new LevelError(code, `${label} must be an integer`);
  }
  return value;
}

function parseSheep(raw: unknown, index: number): Sheep {
  if (!raw || typeof raw !== "object") {
    throw new LevelError("id", `sheep[${index}] is missing`);
  }
  const row = raw as Record<string, unknown>;
  if (typeof row.id !== "string" || row.id.length === 0) {
    throw new LevelError("id", `sheep[${index}] id is missing`);
  }
  const r = reqInt(row.r, "bounds", `sheep ${row.id} r`);
  const c = reqInt(row.c, "bounds", `sheep ${row.id} c`);
  if (!isDir(row.dir)) {
    throw new LevelError("dir", `sheep ${row.id} dir is invalid`);
  }
  return { id: row.id, r, c, dir: row.dir };
}

function parseObstacle(raw: unknown, index: number): Obstacle {
  if (!raw || typeof raw !== "object") {
    throw new LevelError("bounds", `obstacle[${index}] is missing`);
  }
  const row = raw as Record<string, unknown>;
  const r = reqInt(row.r, "bounds", `obstacle[${index}] r`);
  const c = reqInt(row.c, "bounds", `obstacle[${index}] c`);
  const kind = row.kind === "rock" || row.kind === "hay" ? row.kind : undefined;
  return kind ? { r, c, kind } : { r, c };
}

export function parseLevel(raw: unknown): LevelDef {
  if (!raw || typeof raw !== "object") {
    throw new LevelError("pack", "level is missing");
  }
  const row = raw as Record<string, unknown>;
  const id = reqInt(row.id, "size", "id");
  const width = reqInt(row.width, "size", "width");
  const height = reqInt(row.height, "size", "height");
  const maxRotates = reqInt(row.maxRotates, "rotates", "maxRotates");
  if (typeof row.tutorial !== "boolean" || typeof row.rotateTutorial !== "boolean") {
    throw new LevelError("flags", `level ${id} tutorial flags are missing`);
  }
  if (!Array.isArray(row.sheep)) {
    throw new LevelError("sheep-cap", `level ${id} sheep list is missing`);
  }
  if (!Array.isArray(row.obstacles)) {
    throw new LevelError("bounds", `level ${id} obstacles list is missing`);
  }
  const level: LevelDef = {
    id,
    width,
    height,
    sheep: row.sheep.map((sheep, index) => parseSheep(sheep, index)),
    obstacles: row.obstacles.map((obstacle, index) => parseObstacle(obstacle, index)),
    tutorial: row.tutorial,
    rotateTutorial: row.rotateTutorial,
    maxRotates,
    peel: typeof row.peel === "string" ? row.peel : "",
    note: typeof row.note === "string" ? row.note : undefined,
  };
  validateLevel(level);
  return level;
}

export function parseLevelPack(raw: unknown): LevelPack {
  if (!raw || typeof raw !== "object" || !Array.isArray((raw as { levels?: unknown }).levels)) {
    throw new LevelError("pack", "level pack is missing a levels array");
  }
  const levels = (raw as { levels: unknown[] }).levels.map((level) => parseLevel(level));
  const ids = new Set<number>();
  for (const level of levels) {
    if (ids.has(level.id)) {
      throw new LevelError("id", `duplicate level id ${level.id}`);
    }
    ids.add(level.id);
  }
  return { levels };
}

/** Enforces the locked caps and rejects overlapping or out-of-range pieces. */
export function validateLevel(level: LevelDef): void {
  if (
    level.width < 1 ||
    level.height < 1 ||
    level.width > CAPS.maxWidth ||
    level.height > CAPS.maxHeight
  ) {
    throw new LevelError(
      "size",
      `level ${level.id} board ${level.width}x${level.height} exceeds ${CAPS.maxWidth}x${CAPS.maxHeight}`,
    );
  }
  if (level.sheep.length > CAPS.maxSheep) {
    throw new LevelError(
      "sheep-cap",
      `level ${level.id} has ${level.sheep.length} sheep; cap is ${CAPS.maxSheep}`,
    );
  }
  if (level.maxRotates < 0) {
    throw new LevelError("rotates", `level ${level.id} maxRotates is negative`);
  }
  const ids = new Set<string>();
  const occupied = new Set<string>();
  for (const sheep of level.sheep) {
    if (ids.has(sheep.id)) {
      throw new LevelError("id", `level ${level.id} duplicate sheep id ${sheep.id}`);
    }
    ids.add(sheep.id);
    if (!isDir(sheep.dir)) {
      throw new LevelError("dir", `level ${level.id} sheep ${sheep.id} dir is invalid`);
    }
    assertInside(level, sheep.r, sheep.c, `sheep ${sheep.id}`);
    const key = `${sheep.r},${sheep.c}`;
    if (occupied.has(key)) {
      throw new LevelError("overlap", `level ${level.id} cell ${key} has two pieces`);
    }
    occupied.add(key);
  }
  for (const obstacle of level.obstacles) {
    assertInside(level, obstacle.r, obstacle.c, "obstacle");
    const key = `${obstacle.r},${obstacle.c}`;
    if (occupied.has(key)) {
      throw new LevelError("overlap", `level ${level.id} cell ${key} has two pieces`);
    }
    occupied.add(key);
  }
}

function assertInside(level: LevelDef, r: number, c: number, label: string): void {
  if (r < 0 || c < 0 || r >= level.height || c >= level.width) {
    throw new LevelError("bounds", `level ${level.id} ${label} is outside the board`);
  }
}

export function cloneSheep(sheep: readonly Sheep[]): Sheep[] {
  return sheep.map((item) => ({ id: item.id, r: item.r, c: item.c, dir: item.dir }));
}

export function obstacleKind(obstacle: Obstacle): "rock" | "hay" {
  if (obstacle.kind) return obstacle.kind;
  return (obstacle.r + obstacle.c) % 2 === 0 ? "rock" : "hay";
}
