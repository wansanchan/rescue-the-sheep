import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { COPY, HEALTH_LINES } from "../assets/scripts/core/copy.ts";
import { clockwise, canLeave, firstBlocker, isStuck, isWin, showRotateButton, suggestRotate } from "../assets/scripts/core/rules.ts";
import { Session } from "../assets/scripts/core/session.ts";
import type { LevelDef, Obstacle, Sheep } from "../assets/scripts/core/types.ts";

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

describe("canLeave", () => {
  const obstacles: Obstacle[] = [];

  it("lets a sheep facing off the edge leave on an empty ray", () => {
    const flock = [sheep("a", 0, 0, "U")];
    assert.equal(canLeave({ sheep: flock[0]!, flock, obstacles, width: 3, height: 3 }), true);
    assert.equal(firstBlocker({ sheep: flock[0]!, flock, obstacles, width: 3, height: 3 }), null);
  });

  it("blocks when another sheep stands anywhere on the ray", () => {
    const flock = [sheep("a", 1, 0, "R"), sheep("b", 1, 2, "U")];
    assert.equal(canLeave({ sheep: flock[0]!, flock, obstacles, width: 3, height: 3 }), false);
    assert.deepEqual(firstBlocker({ sheep: flock[0]!, flock, obstacles, width: 3, height: 3 }), {
      r: 1,
      c: 2,
    });
  });

  it("does not let a sheep block itself", () => {
    const flock = [sheep("a", 1, 1, "R")];
    assert.equal(canLeave({ sheep: flock[0]!, flock, obstacles, width: 3, height: 3 }), true);
  });

  it("blocks on an obstacle and ignores pieces off the ray", () => {
    const flock = [sheep("a", 0, 0, "D"), sheep("b", 0, 2, "U")];
    const rocks = [{ r: 2, c: 0 }];
    assert.equal(canLeave({ sheep: flock[0]!, flock, obstacles: rocks, width: 3, height: 3 }), false);
    assert.equal(canLeave({ sheep: flock[1]!, flock, obstacles: rocks, width: 3, height: 3 }), true);
  });

  it("requires the whole ray to the edge, not only the next cell", () => {
    const flock = [sheep("a", 0, 0, "R"), sheep("b", 0, 2, "D")];
    assert.equal(canLeave({ sheep: flock[0]!, flock, obstacles, width: 3, height: 3 }), false);
  });
});

describe("rotate", () => {
  it("turns clockwise U → R → D → L → U and spends one use", () => {
    assert.equal(clockwise("U"), "R");
    assert.equal(clockwise("R"), "D");
    assert.equal(clockwise("D"), "L");
    assert.equal(clockwise("L"), "U");
    const session = new Session(level({ maxRotates: 2, sheep: [sheep("a", 1, 1, "U")] }));
    session.select("a");
    const first = session.rotate();
    assert.deepEqual(first, { ok: true, dir: "R" });
    assert.equal(session.rotatesLeft, 1);
    assert.equal(session.sheep[0]!.dir, "R");
    session.rotate();
    assert.equal(session.sheep[0]!.dir, "D");
    assert.equal(session.rotatesLeft, 0);
  });

  it("does nothing and spends nothing without a selection or without quota", () => {
    const session = new Session(level({ maxRotates: 1, sheep: [sheep("a", 0, 0, "L")] }));
    assert.equal(session.rotate().ok, false);
    assert.equal(session.rotatesLeft, 1);
    assert.equal(showRotateButton(0, 0), false);
    assert.equal(showRotateButton(1, 1), true);
    assert.equal(showRotateButton(1, 0), false);
    session.select("a");
    session.rotate();
    assert.equal(session.rotate().ok, false);
    assert.equal(session.sheep[0]!.dir, "U");
    assert.equal(session.rotatesLeft, 0);
  });
});

describe("undo and reset", () => {
  it("restores a leave, including facing and the pen", () => {
    const session = new Session(level({ sheep: [sheep("a", 0, 0, "U"), sheep("b", 2, 2, "L")] }));
    assert.equal(session.tap("a").kind, "left");
    assert.equal(session.pen.length, 1);
    assert.equal(session.undo(), true);
    assert.equal(session.sheep.length, 2);
    assert.equal(session.pen.length, 0);
    assert.equal(session.sheep.find((item) => item.id === "a")!.dir, "U");
  });

  it("restores a rotate and the remaining quota", () => {
    const session = new Session(level({ maxRotates: 1, sheep: [sheep("a", 1, 1, "D")] }));
    session.select("a");
    session.rotate();
    assert.equal(session.undo(), true);
    assert.equal(session.sheep[0]!.dir, "D");
    assert.equal(session.rotatesLeft, 1);
    assert.equal(session.undoDepth, 0);
  });

  it("puts the opening flock, quota, and empty pen back", () => {
    const session = new Session(
      level({ maxRotates: 2, sheep: [sheep("a", 0, 1, "R"), sheep("b", 2, 2, "L")] }),
    );
    session.tap("b");
    session.select("a");
    session.rotate();
    session.reset();
    assert.equal(session.sheep.length, 2);
    assert.equal(session.rotatesLeft, 2);
    assert.deepEqual(session.pen, []);
    assert.equal(session.undoDepth, 0);
    assert.equal(session.sheep.find((item) => item.id === "a")!.dir, "R");
    assert.equal(session.busy, false);
  });

  it("ignores taps, rotates, and undo while a sheep is running", () => {
    const session = new Session(level({ maxRotates: 1, sheep: [sheep("a", 0, 0, "U"), sheep("b", 2, 2, "D")] }));
    session.setBusy(true);
    assert.equal(session.tap("a").kind, "ignored");
    session.select("b");
    assert.equal(session.selectedId, null);
    assert.equal(session.rotate().ok, false);
    assert.equal(session.undo(), false);
    assert.equal(session.sheep.length, 2);
  });
});

describe("win and stuck", () => {
  it("wins only when every sheep has left", () => {
    const session = new Session(level({ sheep: [sheep("a", 0, 0, "L")] }));
    assert.equal(session.isWin(), false);
    assert.equal(isWin(session.sheep), false);
    session.tap("a");
    assert.equal(session.isWin(), true);
  });

  it("opens the stuck state when nobody can leave and no rotates remain", () => {
    const session = new Session(
      level({
        sheep: [sheep("a", 0, 0, "R"), sheep("b", 0, 1, "L")],
        maxRotates: 0,
      }),
    );
    assert.equal(session.tap("a").kind, "blocked");
    assert.equal(session.isStuck(), true);
    assert.equal(session.suggestRotate(), false);
    assert.equal(session.sheep.length, 2);
  });

  it("does not open the stuck modal while a rotate is still available", () => {
    const stuck = {
      flock: [sheep("a", 1, 1, "D")],
      obstacles: [{ r: 2, c: 1 }],
      width: 3,
      height: 3,
      rotatesLeft: 1,
    };
    assert.equal(isStuck(stuck), false);
    assert.equal(suggestRotate(stuck), true);
    assert.equal(isStuck({ ...stuck, rotatesLeft: 0 }), true);
  });
});

describe("locked copy", () => {
  it("uses the rotate tutorial sentence exactly", () => {
    assert.equal(COPY.rotateTutorial, "转个方向，路就通了");
    assert.equal(COPY.win, "小羊都回家啦");
    assert.equal(COPY.stuck, "好像走不通了");
  });

  it("shows the official health notice and an age line for young children", () => {
    assert.equal(COPY.healthTitle, "《健康游戏忠告》");
    assert.equal(COPY.ageLine, "适合3岁以上儿童游玩");
    assert.equal("ageSelf" in COPY, false);
    assert.equal("ageMark" in COPY, false);
    assert.deepEqual([...HEALTH_LINES], [
      "抵制不良游戏，拒绝盗版游戏。",
      "注意自我保护，谨防受骗上当。",
      "适度游戏益脑，沉迷游戏伤身。",
      "合理安排时间，享受健康生活。",
    ]);
  });
});
