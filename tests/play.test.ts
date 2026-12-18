import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { describe, it } from "node:test";
import { parseLevelPack } from "../assets/scripts/core/level.ts";
import { facesTravel, homeWaypoints, layoutPlay, segmentDir } from "../assets/scripts/core/layout.ts";
import { blockedOverlay, textureKey } from "../assets/scripts/core/pose.ts";
import { RunSet } from "../assets/scripts/core/runs.ts";
import { Session } from "../assets/scripts/core/session.ts";
import type { Dir, LevelDef, Sheep } from "../assets/scripts/core/types.ts";

const pack = parseLevelPack(
  JSON.parse(readFileSync(new URL("../assets/resources/levels/levels.json", import.meta.url), "utf8")),
);

function sheep(id: string, r: number, c: number, dir: Sheep["dir"]): Sheep {
  return { id, r, c, dir };
}

function level(partial: Partial<LevelDef> & Pick<LevelDef, "sheep">): LevelDef {
  return {
    id: 99,
    width: 3,
    height: 3,
    obstacles: [],
    tutorial: false,
    rotateTutorial: false,
    maxRotates: 0,
    peel: "",
    ...partial,
  };
}

describe("concurrent escapes", () => {
  it("clears occupancy on tap so the sheep behind can leave while the first is still running", () => {
    const session = new Session(
      level({
        sheep: [sheep("behind", 0, 0, "D"), sheep("front", 1, 0, "D")],
      }),
    );
    const runs = new RunSet();
    assert.equal(session.tap("behind").kind, "blocked");
    assert.equal(blockedOverlay("D").keepUnder, true);
    const left = session.tap("front");
    assert.equal(left.kind, "left");
    assert.equal(session.busy, false);
    assert.equal(runs.start("front"), true);
    assert.equal(session.sheep.some((item) => item.id === "front"), false);
    assert.equal(session.canLeave("behind"), true);
    assert.equal(session.tap("behind").kind, "left");
    assert.equal(runs.start("behind"), true);
    assert.equal(session.tap("front").kind, "ignored");
    assert.equal(session.tap("behind").kind, "ignored");
    assert.equal(runs.start("front"), false);
    assert.equal(session.isWin(), true);
    assert.equal(runs.readyToCelebrate(true), false);
    runs.finish("front");
    assert.equal(runs.readyToCelebrate(session.isWin()), false);
    runs.finish("behind");
    assert.equal(runs.readyToCelebrate(session.isWin()), true);
    assert.deepEqual(runs.arrived(session.pen), ["front", "behind"]);
  });

  it("undo cancels only the restored run, and reset drops every run", () => {
    const session = new Session(
      level({
        maxRotates: 1,
        obstacles: [{ r: 2, c: 1 }],
        sheep: [sheep("a", 0, 0, "L"), sheep("b", 0, 2, "R"), sheep("c", 1, 1, "D")],
      }),
    );
    const runs = new RunSet();
    assert.equal(session.tap("a").kind, "left");
    assert.equal(session.tap("b").kind, "left");
    runs.start("a");
    runs.start("b");
    assert.equal(session.undo(), true);
    const cancelled = runs.reconcile(new Set(session.sheep.map((item) => item.id)), session.pen);
    assert.deepEqual(cancelled, ["b"]);
    assert.equal(runs.has("a"), true);
    assert.equal(runs.has("b"), false);
    assert.equal(session.sheep.some((item) => item.id === "b"), true);
    assert.equal(session.isWin(), false);
    assert.equal(runs.readyToCelebrate(session.isWin()), false);
    session.reset();
    runs.clear();
    assert.equal(runs.size, 0);
    assert.equal(session.pen.length, 0);
    assert.equal(session.sheep.length, 3);
    assert.equal(session.busy, false);
    assert.equal(session.tap("c").kind, "blocked");
    const pose = blockedOverlay("D");
    assert.equal(pose.under, textureKey("idle", "D"));
    assert.equal(pose.over, textureKey("blocked", "D"));
    assert.equal(pose.keepUnder, true);
    assert.equal(session.sheep.length, 3);
  });
});

describe("travel facing", () => {
  const screens = [
    { w: 720, h: 1280 },
    { w: 390, h: 844 },
    { w: 375, h: 667 },
  ];

  it("faces every segment the way the sheep actually moves, including down-facing exits", () => {
    for (const screen of screens) {
      for (const item of pack.levels) {
        const layout = layoutPlay({
          screenW: screen.w,
          screenH: screen.h,
          cols: item.width,
          rows: item.height,
          bannerHeight: 0,
          safeBottom: 0,
        });
        for (const animal of item.sheep) {
          const points = homeWaypoints({
            dir: animal.dir,
            col: animal.c,
            row: animal.r,
            cell: layout.cell,
            board: layout.board,
            paths: layout.paths,
            pen: layout.pen,
          });
          assert.ok(points.length >= 2, `${item.id} ${animal.id}`);
          const first = segmentDir(points[0]!, points[1]!);
          assert.equal(first, animal.dir, `level ${item.id} ${animal.id} leaves ${first}`);
          for (let index = 1; index < points.length; index += 1) {
            const from = points[index - 1]!;
            const to = points[index]!;
            const dir = segmentDir(from, to);
            assert.equal(facesTravel(dir, from, to), true, `${item.id} ${animal.id} ${dir}`);
            assert.equal(textureKey("run", dir), `sheep_run_${dir}`);
          }
        }
      }
    }
  });

  it("sends the level-1 down-facing sheep down, then left, never backwards", () => {
    const layout = layoutPlay({
      screenW: 390,
      screenH: 844,
      cols: 3,
      rows: 3,
      bannerHeight: 0,
      safeBottom: 0,
    });
    const points = homeWaypoints({
      dir: "D",
      col: 1,
      row: 0,
      cell: layout.cell,
      board: layout.board,
      paths: layout.paths,
      pen: layout.pen,
    });
    const dirs: Dir[] = [];
    for (let index = 1; index < points.length; index += 1) {
      const from = points[index - 1]!;
      const to = points[index]!;
      const dir = segmentDir(from, to);
      dirs.push(dir);
      assert.equal(facesTravel(dir, from, to), true);
    }
    assert.equal(dirs[0], "D");
    assert.ok(dirs.includes("L"));
    assert.ok(dirs.includes("U"));
    assert.equal(dirs.includes("R") || dirs.includes("L"), true);
  });
});

describe("run sprite facing", () => {
  it("draws sheep_run_L looking left and sheep_run_D looking toward the camera", () => {
    const runL = eyeOffset("sheep_run_L.png");
    const runR = eyeOffset("sheep_run_R.png");
    const idleL = eyeOffset("sheep_idle_L.png");
    const idleR = eyeOffset("sheep_idle_R.png");
    assert.ok(runL.x < -15, `run L eyes at ${runL.x}`);
    assert.ok(runR.x > 15, `run R eyes at ${runR.x}`);
    assert.ok(idleL.x < -10);
    assert.ok(idleR.x > 10);
    assert.ok(upperDark("sheep_run_D.png") > 400);
    assert.ok(upperDark("sheep_run_U.png") < 80);
    for (const pose of ["idle", "run", "happy", "blocked"]) {
      for (const dir of ["U", "D", "L", "R"]) {
        const bytes = readFileSync(new URL(`../assets/resources/textures/sheep_${pose}_${dir}.png`, import.meta.url));
        assert.ok(bytes.length > 32, `sheep_${pose}_${dir}`);
      }
    }
  });
});

function eyeOffset(name: string): { x: number; y: number } {
  const { width, height, rows } = readPng(name);
  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;
  let sx = 0;
  let sy = 0;
  let n = 0;
  for (let y = 0; y < height; y += 1) {
    const row = rows[y]!;
    for (let x = 0; x < width; x += 1) {
      const i = x * 4;
      const r = row[i]!;
      const g = row[i + 1]!;
      const b = row[i + 2]!;
      const a = row[i + 3]!;
      if (a < 20) continue;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (r < 90 && g < 90 && b < 100 && a > 180) {
        sx += x;
        sy += y;
        n += 1;
      }
    }
  }
  assert.ok(n > 0, name);
  return { x: sx / n - (minX + maxX) / 2, y: sy / n - (minY + maxY) / 2 };
}

function upperDark(name: string): number {
  const { width, height, rows } = readPng(name);
  let minY = height;
  let maxY = 0;
  for (let y = 0; y < height; y += 1) {
    const row = rows[y]!;
    for (let x = 0; x < width; x += 1) {
      if (row[x * 4 + 3]! < 20) continue;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  const mid = (minY + maxY) / 2;
  let count = 0;
  for (let y = 0; y < height; y += 1) {
    if (y >= mid) continue;
    const row = rows[y]!;
    for (let x = 0; x < width; x += 1) {
      const i = x * 4;
      if (row[i]! < 90 && row[i + 1]! < 90 && row[i + 2]! < 100 && row[i + 3]! > 180) count += 1;
    }
  }
  return count;
}

function readPng(name: string): { width: number; height: number; rows: Uint8Array[] } {
  const data = readFileSync(new URL(`../assets/resources/textures/${name}`, import.meta.url));
  let pos = 8;
  let width = 0;
  let height = 0;
  const parts: Buffer[] = [];
  while (pos < data.length) {
    const length = data.readUInt32BE(pos);
    const tag = data.toString("ascii", pos + 4, pos + 8);
    const chunk = data.subarray(pos + 8, pos + 8 + length);
    pos += 12 + length;
    if (tag === "IHDR") {
      width = chunk.readUInt32BE(0);
      height = chunk.readUInt32BE(4);
    } else if (tag === "IDAT") parts.push(chunk);
    else if (tag === "IEND") break;
  }
  const raw = inflateSync(Buffer.concat(parts));
  const stride = width * 4;
  let offset = 0;
  let prev = Buffer.alloc(stride);
  const rows: Uint8Array[] = [];
  for (let y = 0; y < height; y += 1) {
    const filter = raw[offset]!;
    offset += 1;
    const row = Buffer.from(raw.subarray(offset, offset + stride));
    offset += stride;
    if (filter === 1) {
      for (let x = 0; x < stride; x += 1) row[x] = (row[x]! + (x >= 4 ? row[x - 4]! : 0)) & 255;
    } else if (filter === 2) {
      for (let x = 0; x < stride; x += 1) row[x] = (row[x]! + prev[x]!) & 255;
    } else if (filter === 3) {
      for (let x = 0; x < stride; x += 1) {
        const left = x >= 4 ? row[x - 4]! : 0;
        row[x] = (row[x]! + ((left + prev[x]!) >> 1)) & 255;
      }
    } else if (filter === 4) {
      for (let x = 0; x < stride; x += 1) {
        const a = x >= 4 ? row[x - 4]! : 0;
        const b = prev[x]!;
        const c = x >= 4 ? prev[x - 4]! : 0;
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        const pick = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        row[x] = (row[x]! + pick) & 255;
      }
    }
    prev = row;
    rows.push(row);
  }
  return { width, height, rows };
}
