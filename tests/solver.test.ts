import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { parseLevelPack } from "../assets/scripts/core/level.ts";
import { countRotates, replaySolution, solve } from "../assets/scripts/core/solver.ts";
import { Session } from "../assets/scripts/core/session.ts";

const pack = parseLevelPack(
  JSON.parse(readFileSync(new URL("../assets/resources/levels/levels.json", import.meta.url), "utf8")),
);

describe("solvability of the 30 official levels", () => {
  for (const level of pack.levels) {
    it(`level ${level.id} is solvable within maxRotates ${level.maxRotates}`, () => {
      const steps = solve(level);
      assert.ok(steps, `level ${level.id} has no solution`);
      assert.ok(countRotates(steps!) <= level.maxRotates);
      assert.equal(replaySolution(level, steps!), true);
    });
  }

  it("level 13 needs exactly one rotate", () => {
    const level = pack.levels.find((item) => item.id === 13)!;
    assert.equal(solve(level, 0), null);
    const steps = solve(level, 1);
    assert.ok(steps);
    assert.equal(countRotates(steps!), 1);
    assert.equal(replaySolution(level, steps!), true);
  });

  it("does not treat a blocked pair with zero rotates as solved", () => {
    const level = {
      id: 100,
      width: 3,
      height: 3,
      sheep: [
        { id: "a", r: 0, c: 0, dir: "R" as const },
        { id: "b", r: 0, c: 1, dir: "L" as const },
      ],
      obstacles: [],
      tutorial: false,
      rotateTutorial: false,
      maxRotates: 0,
      peel: "",
    };
    assert.equal(solve(level), null);
    const session = new Session(level);
    assert.equal(session.isStuck(), true);
  });
});
