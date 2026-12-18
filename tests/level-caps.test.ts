import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { LevelError } from "../assets/scripts/core/types.ts";
import { parseLevel, parseLevelPack, validateLevel } from "../assets/scripts/core/level.ts";
import { solve } from "../assets/scripts/core/solver.ts";
import type { LevelDef, Sheep } from "../assets/scripts/core/types.ts";

function base(overrides: Partial<LevelDef> = {}): LevelDef {
  const sheep: Sheep[] = overrides.sheep ?? [{ id: "s1", r: 0, c: 0, dir: "R" }];
  return {
    id: 1,
    width: 3,
    height: 3,
    sheep,
    obstacles: [],
    tutorial: false,
    rotateTutorial: false,
    maxRotates: 0,
    peel: "",
    ...overrides,
  };
}

describe("cap checks", () => {
  it("rejects a board bigger than 9x9", () => {
    assert.throws(() => validateLevel(base({ width: 10, height: 3 })), (error: unknown) => {
      return error instanceof LevelError && error.code === "size";
    });
    assert.throws(() => validateLevel(base({ width: 3, height: 10 })), (error: unknown) => {
      return error instanceof LevelError && error.code === "size";
    });
  });

  it("rejects more than 30 sheep and accepts the cap", () => {
    const sheep: Sheep[] = [];
    for (let i = 0; i < 30; i += 1) {
      sheep.push({ id: `s${i}`, r: Math.floor(i / 9), c: i % 9, dir: "U" });
    }
    validateLevel(base({ width: 9, height: 9, sheep }));
    sheep.push({ id: "extra", r: 8, c: 8, dir: "D" });
    assert.throws(() => validateLevel(base({ width: 9, height: 9, sheep })), (error: unknown) => {
      return error instanceof LevelError && error.code === "sheep-cap";
    });
  });

  it("rejects overlaps, off-board pieces, bad directions, and negative rotates", () => {
    assert.throws(
      () =>
        validateLevel(
          base({
            sheep: [
              { id: "a", r: 0, c: 0, dir: "U" },
              { id: "b", r: 0, c: 0, dir: "D" },
            ],
          }),
        ),
      (error: unknown) => error instanceof LevelError && error.code === "overlap",
    );
    assert.throws(
      () => validateLevel(base({ obstacles: [{ r: 0, c: 0 }] })),
      (error: unknown) => error instanceof LevelError && error.code === "overlap",
    );
    assert.throws(
      () => validateLevel(base({ sheep: [{ id: "a", r: 3, c: 0, dir: "U" }] })),
      (error: unknown) => error instanceof LevelError && error.code === "bounds",
    );
    assert.throws(() => parseLevel({ ...base(), dir: "X", sheep: [{ id: "a", r: 0, c: 0, dir: "X" }] }));
    assert.throws(
      () => validateLevel(base({ maxRotates: -1 })),
      (error: unknown) => error instanceof LevelError && error.code === "rotates",
    );
  });

  it("refuses to search a level that breaks the caps", () => {
    assert.throws(() => solve(base({ width: 12, height: 12, sheep: [{ id: "a", r: 0, c: 0, dir: "U" }] })));
  });

  it("loads the official pack inside the caps", () => {
    const raw = JSON.parse(
      readFileSync(new URL("../assets/resources/levels/levels.json", import.meta.url), "utf8"),
    );
    const pack = parseLevelPack(raw);
    assert.equal(pack.levels.length, 30);
    assert.equal(raw.caps.maxWidth, 9);
    assert.equal(raw.caps.maxHeight, 9);
    assert.equal(raw.caps.maxSheep, 30);
    const first = pack.levels[0]!;
    assert.equal(first.width, 3);
    assert.equal(first.height, 3);
    assert.equal(first.sheep.length, 3);
    assert.equal(new Set(first.sheep.map((item) => item.dir)).size, 3);
    for (const level of pack.levels.slice(0, 10)) {
      assert.equal(level.maxRotates, 0);
    }
    const tutorial = pack.levels[12]!;
    assert.equal(tutorial.id, 13);
    assert.equal(tutorial.rotateTutorial, true);
    assert.equal(tutorial.maxRotates, 1);
    assert.equal(tutorial.obstacles.length, 1);
    for (const level of pack.levels) {
      validateLevel(level);
      assert.ok(level.sheep.length <= 30);
      assert.ok(level.width <= 9 && level.height <= 9);
    }
  });

  it("grows from 3×3 to 9×9 and from 3 sheep to 30", () => {
    const raw = JSON.parse(
      readFileSync(new URL("../assets/resources/levels/levels.json", import.meta.url), "utf8"),
    );
    const pack = parseLevelPack(raw);
    for (const size of [3, 4, 5, 6, 7, 8, 9]) {
      assert.ok(
        pack.levels.some((level) => level.width === size && level.height === size),
        `missing ${size}×${size}`,
      );
    }
    const last = pack.levels[pack.levels.length - 1]!;
    assert.equal(last.width, 9);
    assert.equal(last.height, 9);
    assert.equal(last.sheep.length, 30);
    let sheep = 0;
    let size = 0;
    for (const level of pack.levels) {
      assert.equal(level.width, level.height);
      assert.ok(level.sheep.length >= sheep, `level ${level.id} sheep went backwards`);
      assert.ok(level.width >= size, `level ${level.id} board shrank`);
      sheep = level.sheep.length;
      size = level.width;
    }
    assert.ok(pack.levels.filter((level) => level.width === 9).every((level) => level.sheep.length >= 28));
  });
});
