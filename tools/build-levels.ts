/**
 * Rebuild assets/resources/levels/levels.json.
 * Level 1 stays the original 3×3 tutorial. Later levels grow the board
 * from 3×3 to 9×9 and the flock from 3 sheep to 30.
 * Chains face a clear edge, so the solver peels in linear time.
 * From level 13 one sheep faces a rock and needs a single clockwise turn.
 */
import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { validateLevel } from "../assets/scripts/core/level.ts";
import { countRotates, solve } from "../assets/scripts/core/solver.ts";
import { CLOCKWISE, DELTA, type Dir, type LevelDef, type Obstacle, type Sheep } from "../assets/scripts/core/types.ts";

const DIRS: Dir[] = ["U", "R", "D", "L"];

interface Spec {
  id: number;
  n: number;
  sheep: number;
  obstacles: number;
  maxRotates: number;
  tutorial?: boolean;
  rotateTutorial?: boolean;
  lock?: boolean;
}

const CURVE: Spec[] = [
  { id: 1, n: 3, sheep: 3, obstacles: 0, maxRotates: 0, tutorial: true },
  { id: 2, n: 3, sheep: 3, obstacles: 0, maxRotates: 0 },
  { id: 3, n: 3, sheep: 4, obstacles: 0, maxRotates: 0 },
  { id: 4, n: 3, sheep: 5, obstacles: 1, maxRotates: 0 },
  { id: 5, n: 4, sheep: 6, obstacles: 0, maxRotates: 0 },
  { id: 6, n: 4, sheep: 7, obstacles: 1, maxRotates: 0 },
  { id: 7, n: 4, sheep: 8, obstacles: 1, maxRotates: 0 },
  { id: 8, n: 4, sheep: 9, obstacles: 2, maxRotates: 0 },
  { id: 9, n: 5, sheep: 10, obstacles: 1, maxRotates: 0 },
  { id: 10, n: 5, sheep: 11, obstacles: 2, maxRotates: 0 },
  { id: 11, n: 5, sheep: 12, obstacles: 2, maxRotates: 0 },
  { id: 12, n: 5, sheep: 13, obstacles: 2, maxRotates: 0 },
  { id: 13, n: 5, sheep: 13, obstacles: 1, maxRotates: 1, rotateTutorial: true, lock: true },
  { id: 14, n: 6, sheep: 15, obstacles: 2, maxRotates: 1, lock: true },
  { id: 15, n: 6, sheep: 16, obstacles: 3, maxRotates: 1, lock: true },
  { id: 16, n: 6, sheep: 18, obstacles: 3, maxRotates: 2, lock: true },
  { id: 17, n: 6, sheep: 19, obstacles: 3, maxRotates: 2, lock: true },
  { id: 18, n: 7, sheep: 20, obstacles: 3, maxRotates: 2, lock: true },
  { id: 19, n: 7, sheep: 22, obstacles: 4, maxRotates: 2, lock: true },
  { id: 20, n: 7, sheep: 23, obstacles: 4, maxRotates: 3, lock: true },
  { id: 21, n: 7, sheep: 24, obstacles: 4, maxRotates: 3, lock: true },
  { id: 22, n: 8, sheep: 25, obstacles: 4, maxRotates: 3, lock: true },
  { id: 23, n: 8, sheep: 26, obstacles: 5, maxRotates: 3, lock: true },
  { id: 24, n: 8, sheep: 27, obstacles: 5, maxRotates: 3, lock: true },
  { id: 25, n: 8, sheep: 28, obstacles: 5, maxRotates: 4, lock: true },
  { id: 26, n: 9, sheep: 28, obstacles: 5, maxRotates: 3, lock: true },
  { id: 27, n: 9, sheep: 29, obstacles: 5, maxRotates: 4, lock: true },
  { id: 28, n: 9, sheep: 30, obstacles: 6, maxRotates: 4, lock: true },
  { id: 29, n: 9, sheep: 30, obstacles: 6, maxRotates: 4, lock: true },
  { id: 30, n: 9, sheep: 30, obstacles: 6, maxRotates: 4, lock: true },
];

const LEVEL_ONE: LevelDef = {
  id: 1,
  width: 3,
  height: 3,
  sheep: [
    { id: "s1", r: 0, c: 0, dir: "R" },
    { id: "s2", r: 0, c: 1, dir: "D" },
    { id: "s3", r: 2, c: 2, dir: "L" },
  ],
  obstacles: [],
  tutorial: true,
  rotateTutorial: false,
  maxRotates: 0,
  peel: "走(0,1)↓ → 走(0,0)→；走(2,2)← 随时。教学：三朝向。",
};

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function key(r: number, c: number): string {
  return `${r},${c}`;
}

function inside(n: number, r: number, c: number): boolean {
  return r >= 0 && c >= 0 && r < n && c < n;
}

function rayClear(n: number, r: number, c: number, dir: Dir, blocked: Set<string>): boolean {
  const { dr, dc } = DELTA[dir];
  let rr = r + dr;
  let cc = c + dc;
  while (inside(n, rr, cc)) {
    if (blocked.has(key(rr, cc))) return false;
    rr += dr;
    cc += dc;
  }
  return true;
}

function build(spec: Spec, salt: number): LevelDef | null {
  if (spec.id === 1) return { ...LEVEL_ONE, sheep: LEVEL_ONE.sheep.map((sheep) => ({ ...sheep })) };
  const n = spec.n;
  const rand = mulberry32(spec.id * 10007 + salt * 97 + 13);
  const blocked = new Set<string>();
  const reserved = new Set<string>();
  const obstacles: Obstacle[] = [];
  const sheep: Sheep[] = [];

  const skip = (r: number, c: number) => blocked.has(key(r, c)) || reserved.has(key(r, c));

  if (spec.lock) {
    const options: Array<{ r: number; c: number; dir: Dir; rr: number; rc: number }> = [];
    for (let r = 0; r < n; r += 1) {
      for (let c = 0; c < n; c += 1) {
        for (const dir of DIRS) {
          const { dr, dc } = DELTA[dir];
          const rr = r + dr;
          const rc = c + dc;
          if (!inside(n, rr, rc)) continue;
          const turned = CLOCKWISE[dir];
          if (!rayClear(n, r, c, turned, blocked)) continue;
          options.push({ r, c, dir, rr, rc });
        }
      }
    }
    if (options.length === 0) return null;
    const pick = options[Math.floor(rand() * options.length)]!;
    obstacles.push({ r: pick.rr, c: pick.rc, kind: "rock" });
    blocked.add(key(pick.rr, pick.rc));
    sheep.push({ id: "s1", r: pick.r, c: pick.c, dir: pick.dir });
    blocked.add(key(pick.r, pick.c));
    const { dr, dc } = DELTA[CLOCKWISE[pick.dir]];
    let rr = pick.r + dr;
    let cc = pick.c + dc;
    while (inside(n, rr, cc)) {
      reserved.add(key(rr, cc));
      rr += dr;
      cc += dc;
    }
  }

  const extra = Math.max(0, spec.obstacles - obstacles.length);
  const spots: Array<{ r: number; c: number }> = [];
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      if (!skip(r, c)) spots.push({ r, c });
    }
  }
  for (let i = spots.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const swap = spots[i]!;
    spots[i] = spots[j]!;
    spots[j] = swap;
  }
  let placedRocks = 0;
  for (const spot of spots) {
    if (placedRocks >= extra) break;
    if (skip(spot.r, spot.c)) continue;
    const kind = placedRocks % 2 === 0 ? "hay" : "rock";
    obstacles.push({ r: spot.r, c: spot.c, kind });
    blocked.add(key(spot.r, spot.c));
    placedRocks += 1;
  }

  const longest = spec.n <= 3 ? 2 : spec.n <= 5 ? 3 : 4;
  let dirCursor = 0;
  const want = spec.sheep;
  let guard = 0;
  while (sheep.length < want && guard < 400) {
    guard += 1;
    const remaining = want - sheep.length;
    const length = Math.min(longest, remaining, Math.max(1, 1 + Math.floor(rand() * longest)));
    const dir = DIRS[dirCursor % DIRS.length]!;
    dirCursor += 1;
    const { dr, dc } = DELTA[dir];
    const candidates: Array<Array<{ r: number; c: number }>> = [];
    for (let r = 0; r < n; r += 1) {
      for (let c = 0; c < n; c += 1) {
        if (skip(r, c) || !rayClear(n, r, c, dir, blocked)) continue;
        const cells = [{ r, c }];
        let ok = true;
        for (let step = 1; step < length; step += 1) {
          const rr = r - dr * step;
          const cc = c - dc * step;
          if (!inside(n, rr, cc) || skip(rr, cc)) {
            ok = false;
            break;
          }
          cells.push({ r: rr, c: cc });
        }
        if (ok) candidates.push(cells);
      }
    }
    if (candidates.length === 0) {
      if (length === 1) break;
      continue;
    }
    const cells = candidates[Math.floor(rand() * candidates.length)]!;
    for (const cell of cells) {
      sheep.push({ id: `s${sheep.length + 1}`, r: cell.r, c: cell.c, dir });
      blocked.add(key(cell.r, cell.c));
    }
  }
  if (sheep.length !== want) return null;
  if (obstacles.length !== spec.obstacles) return null;

  const dirs = new Set(sheep.map((item) => item.dir));
  if (spec.n >= 4 && sheep.length >= 6 && dirs.size < 3) return null;

  const level: LevelDef = {
    id: spec.id,
    width: n,
    height: n,
    sheep,
    obstacles,
    tutorial: Boolean(spec.tutorial),
    rotateTutorial: Boolean(spec.rotateTutorial),
    maxRotates: spec.maxRotates,
    peel: note(spec),
  };
  validateLevel(level);
  const steps = solve(level);
  if (!steps || countRotates(steps) > spec.maxRotates) return null;
  if (spec.lock) {
    if (solve(level, 0) !== null) return null;
    if (countRotates(steps) !== 1) return null;
  }
  return level;
}

function note(spec: Spec): string {
  if (spec.rotateTutorial) return "转个方向，路就通了";
  if (spec.lock) return `${spec.n}×${spec.n}，${spec.sheep} 只羊，先把挡路的羊转一格`;
  if (spec.obstacles > 0) return `${spec.n}×${spec.n}，${spec.sheep} 只羊，绕开草垛和石头`;
  return `${spec.n}×${spec.n}，${spec.sheep} 只羊，按脸朝的空地依次送回家`;
}

function main(): void {
  const levels: LevelDef[] = [];
  for (const spec of CURVE) {
    let level: LevelDef | null = null;
    for (let salt = 0; salt < 80 && !level; salt += 1) {
      level = build(spec, salt);
    }
    if (!level) {
      throw new Error(`could not build level ${spec.id}`);
    }
    levels.push(level);
    console.log(
      `level ${level.id}: ${level.width}×${level.height} sheep ${level.sheep.length} obstacles ${level.obstacles.length} rotates ${level.maxRotates}`,
    );
  }
  const pack = {
    source: "《解救小羊》关卡坡度：棋盘从 3×3 递增到 9×9，小羊从 3 只递增到 30 只。第 1 关保留教学布局，第 13 关是一次顺时针转向教学。",
    caps: { maxWidth: 9, maxHeight: 9, maxSheep: 30 },
    coord: "row 0 is top, col 0 is left",
    dir: "U/D/L/R; clockwise rotate U→R→D→L→U",
    levels,
  };
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const target = resolve(root, "assets/resources/levels/levels.json");
  writeFileSync(target, `${JSON.stringify(pack, null, 2)}\n`);
  console.log(target);
}

main();
