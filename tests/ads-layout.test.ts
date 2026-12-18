import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  AdConfigError,
  TrafficMainAds,
  isPlaceholderAdUnit,
  parseAdConfig,
  requiredGrassPx,
  shouldOfferInterstitial,
  type BannerHandle,
  type InterstitialHandle,
  type WxAdFactory,
} from "../assets/scripts/core/ads.ts";
import { DESIGN_H, DESIGN_W, EMPTY_GRASS, MIN_CELL, homeWaypoints, layoutPlay, overlaps } from "../assets/scripts/core/layout.ts";
import type { Dir } from "../assets/scripts/core/types.ts";
import { Progress, memoryStore } from "../assets/scripts/core/progress.ts";

function fakeBanner(behavior: "ok" | "error" | "throw"): BannerHandle {
  const style = { left: 0, top: 0, width: 300, height: 120, realHeight: 120 };
  return {
    style,
    onResize(cb) {
      if (behavior === "ok") cb({ width: 360, height: 120 });
    },
    onError(cb) {
      if (behavior === "error") cb(new Error("no fill"));
    },
    onLoad(cb) {
      if (behavior === "ok") cb();
    },
    show: async () => undefined,
    hide() {},
    destroy() {},
  };
}

function factory(options: {
  banner?: "ok" | "error" | "throw";
  show?: "ok" | "fail" | "hang";
  showDelayMs?: number;
}): { api: WxAdFactory; shows: number; banners: number } {
  const state = { shows: 0, banners: 0 };
  const api: WxAdFactory = {
    createBannerAd() {
      state.banners += 1;
      if (options.banner === "throw") throw new Error("create failed");
      return fakeBanner(options.banner ?? "ok");
    },
    createInterstitialAd() {
      const ad: InterstitialHandle = {
        load: async () => undefined,
        show: () => {
          state.shows += 1;
          if (options.show === "fail") return Promise.reject(new Error("frequency"));
          if (options.show === "hang") return new Promise(() => undefined);
          return new Promise((resolve) => setTimeout(resolve, options.showDelayMs ?? 0));
        },
        destroy() {},
        onError() {},
      };
      return ad;
    },
  };
  return { api, shows: 0, banners: 0, ...state, get showsLive() { return state.shows; }, get bannersLive() { return state.banners; } };
}

describe("ads", () => {
  it("keeps placeholder ids from creating ads", async () => {
    assert.equal(isPlaceholderAdUnit(""), true);
    assert.equal(isPlaceholderAdUnit("TODO"), true);
    assert.equal(isPlaceholderAdUnit("TODO:fill-later"), true);
    const made = factory({ banner: "ok" });
    const notices: string[] = [];
    const ads = new TrafficMainAds({
      config: parseAdConfig({
        bannerAdUnitId: "",
        interstitialAdUnitId: "TODO",
        bannerRefreshIntervalMs: 30000,
      }),
      factory: made.api,
      screen: { screenWidth: 375, screenHeight: 812 },
      onGrass: (notice) => notices.push(notice.kind),
      scheduler: { setInterval: () => 1, clearInterval() {} },
    });
    ads.mountBanner();
    const outcome = await ads.onLeaveSuccess(5);
    assert.deepEqual(notices, ["empty"]);
    assert.equal(made.bannersLive, 0);
    assert.equal(outcome.proceeded, true);
    assert.equal(outcome.interstitial, "skipped");
    assert.equal(ads.boardOffsetY, 0);
  });

  it("reserves grass from onResize and keeps an empty pasture when the banner fails", () => {
    const notices: Array<{ kind: string; height?: number }> = [];
    const ok = new TrafficMainAds({
      config: parseAdConfig({ bannerAdUnitId: "banner-test", interstitialAdUnitId: "", bannerRefreshIntervalMs: 30000 }),
      factory: factory({ banner: "ok" }).api,
      screen: { screenWidth: 375, screenHeight: 812 },
      onGrass: (notice) =>
        notices.push(notice.kind === "banner" ? { kind: notice.kind, height: notice.heightPx } : { kind: notice.kind }),
      scheduler: { setInterval: () => 1, clearInterval() {} },
      safeBottomPx: 20,
    });
    ok.mountBanner();
    assert.equal(notices.some((notice) => notice.kind === "banner" && notice.height === 120), true);
    assert.equal(requiredGrassPx({ kind: "banner", heightPx: 120, widthPx: 360 }, 20, 168), 168);
    assert.equal(requiredGrassPx({ kind: "banner", heightPx: 200, widthPx: 360 }, 34, 168), 234);

    const failedNotices: string[] = [];
    const failed = new TrafficMainAds({
      config: parseAdConfig({ bannerAdUnitId: "banner-test", interstitialAdUnitId: "", bannerRefreshIntervalMs: 30000 }),
      factory: factory({ banner: "error" }).api,
      screen: { screenWidth: 375, screenHeight: 812 },
      onGrass: (notice) => failedNotices.push(notice.kind),
      scheduler: { setInterval: () => 1, clearInterval() {} },
    });
    failed.mountBanner();
    assert.equal(failedNotices.at(-1), "empty");
    assert.equal(failed.boardOffsetY, 0);

    const thrown = new TrafficMainAds({
      config: parseAdConfig({ bannerAdUnitId: "banner-test", interstitialAdUnitId: "", bannerRefreshIntervalMs: 30000 }),
      factory: factory({ banner: "throw" }).api,
      screen: { screenWidth: 375, screenHeight: 812 },
      onGrass: (notice) => failedNotices.push(notice.kind),
      scheduler: { setInterval: () => 1, clearInterval() {} },
    });
    thrown.mountBanner();
    assert.equal(failedNotices.at(-1), "empty");
  });

  it("offers an interstitial only on every 5th clear, and a failed show still continues", async () => {
    assert.equal(shouldOfferInterstitial(0), false);
    assert.equal(shouldOfferInterstitial(4), false);
    assert.equal(shouldOfferInterstitial(5), true);
    assert.equal(shouldOfferInterstitial(10), true);
    const made = factory({ show: "fail" });
    let interval = 0;
    const ads = new TrafficMainAds({
      config: parseAdConfig({
        bannerAdUnitId: "",
        interstitialAdUnitId: "inter-test",
        bannerRefreshIntervalMs: 30000,
      }),
      factory: made.api,
      screen: { screenWidth: 375, screenHeight: 812 },
      onGrass: () => undefined,
      scheduler: {
        setInterval: (_fn, ms) => {
          interval = ms;
          return 1;
        },
        clearInterval() {},
      },
    });
    const early = await ads.onLeaveSuccess(4);
    assert.equal(early.interstitial, "skipped");
    assert.equal(made.showsLive, 0);
    const failed = await ads.onLeaveSuccess(10);
    assert.equal(failed.proceeded, true);
    assert.equal(failed.interstitial, "failed");
    assert.equal(made.showsLive, 1);
    const again = await ads.onLeaveSuccess(10);
    assert.equal(made.showsLive, 2);
    assert.equal(again.proceeded, true);
    ads.mountBanner();
    assert.equal(interval, 0);

    const shown = factory({ show: "ok" });
    const okAds = new TrafficMainAds({
      config: parseAdConfig({ bannerAdUnitId: "", interstitialAdUnitId: "inter-test", bannerRefreshIntervalMs: 30000 }),
      factory: shown.api,
      screen: { screenWidth: 375, screenHeight: 812 },
      onGrass: () => undefined,
    });
    const success = await okAds.onLeaveSuccess(5);
    assert.equal(success.interstitial, "shown");
    assert.equal(success.proceeded, true);
  });

  it("treats a hanging show() as a silent failure and still proceeds", async () => {
    const made = factory({ show: "hang" });
    const ads = new TrafficMainAds({
      config: parseAdConfig({ bannerAdUnitId: "", interstitialAdUnitId: "inter-test", bannerRefreshIntervalMs: 30000 }),
      factory: made.api,
      screen: { screenWidth: 375, screenHeight: 812 },
      onGrass: () => undefined,
      showTimeoutMs: 20,
    });
    const outcome = await ads.onLeaveSuccess(15);
    assert.equal(outcome.proceeded, true);
    assert.equal(outcome.interstitial, "failed");
    assert.equal(made.showsLive, 1);
  });

  it("rejects a banner refresh faster than 30 seconds", () => {
    assert.throws(
      () => parseAdConfig({ bannerAdUnitId: "", interstitialAdUnitId: "", bannerRefreshIntervalMs: 29999 }),
      (error: unknown) => error instanceof AdConfigError,
    );
    const config = parseAdConfig({ bannerRefreshIntervalMs: 30000 });
    assert.equal(config.bannerRefreshIntervalMs, 30000);
  });

  it("records the refresh interval and does not schedule a faster one", () => {
    let seen = 0;
    const ads = new TrafficMainAds({
      config: parseAdConfig({ bannerAdUnitId: "banner-test", interstitialAdUnitId: "", bannerRefreshIntervalMs: 30000 }),
      factory: factory({ banner: "ok" }).api,
      screen: { screenWidth: 400, screenHeight: 800 },
      onGrass: () => undefined,
      scheduler: {
        setInterval: (_fn, ms) => {
          seen = ms;
          return 7;
        },
        clearInterval() {},
      },
    });
    ads.mountBanner();
    assert.equal(seen, 30000);
  });
});

describe("layout", () => {
  it("puts the pen on top, the board in the middle, and the grass at the bottom", () => {
    const layout = layoutPlay({
      screenW: DESIGN_W,
      screenH: DESIGN_H,
      cols: 3,
      rows: 3,
      bannerHeight: 0,
      safeBottom: 0,
    });
    assert.ok(layout.pen.y < layout.board.y);
    assert.ok(layout.board.y + layout.board.h <= layout.grass.y);
    assert.ok(layout.toolbar.y + layout.toolbar.h <= layout.board.y);
    assert.equal(layout.boardOverlapsGrass, false);
    assert.equal(layout.buttonsInGrass, false);
    assert.ok(layout.cell >= MIN_CELL);
    assert.equal(overlaps(layout.toolbar, layout.grass), false);
  });

  it("keeps a 9x9 cell at least 44 and clear of the grass, including a loaded banner", () => {
    for (const bannerHeight of [0, 200]) {
      const layout = layoutPlay({
        screenW: DESIGN_W,
        screenH: DESIGN_H,
        cols: 9,
        rows: 9,
        bannerHeight,
        safeBottom: bannerHeight > 0 ? 24 : 0,
      });
      assert.equal(layout.cellBelowMin, false, `banner ${bannerHeight}`);
      assert.equal(layout.boardOverlapsGrass, false);
      assert.equal(layout.buttonsInGrass, false);
      if (bannerHeight > 0) {
        assert.ok(layout.grass.h >= bannerHeight + 24);
      } else {
        assert.equal(layout.grass.h, EMPTY_GRASS);
      }
    }
  });

  it("keeps the board and the buttons off the grass on a short screen", () => {
    const layout = layoutPlay({
      screenW: 720,
      screenH: 900,
      cols: 9,
      rows: 9,
      bannerHeight: 80,
      safeBottom: 20,
    });
    assert.equal(layout.boardOverlapsGrass, false);
    assert.equal(layout.buttonsInGrass, false);
    assert.ok(layout.board.y + layout.board.h <= layout.grass.y);
    assert.ok(layout.grass.h >= 100);
  });

  it("does not push the board up when the banner fails", () => {
    const empty = layoutPlay({
      screenW: DESIGN_W,
      screenH: DESIGN_H,
      cols: 6,
      rows: 6,
      bannerHeight: 0,
      safeBottom: 0,
    });
    const failed = layoutPlay({
      screenW: DESIGN_W,
      screenH: DESIGN_H,
      cols: 6,
      rows: 6,
      bannerHeight: 0,
      safeBottom: 0,
    });
    const collapsed = layoutPlay({
      screenW: DESIGN_W,
      screenH: DESIGN_H,
      cols: 6,
      rows: 6,
      bannerHeight: 0,
      safeBottom: 0,
      reserveEmptyGrass: false,
    });
    assert.equal(failed.board.y, empty.board.y);
    assert.notEqual(collapsed.board.y, empty.board.y);
    assert.equal(failed.grass.h, EMPTY_GRASS);
    assert.equal(collapsed.grass.h, 0);
    assert.ok(empty.board.y + empty.board.h <= empty.grass.y);
  });

  it("reserves half-height grass and side lanes that meet the pen", () => {
    const layout = layoutPlay({
      screenW: DESIGN_W,
      screenH: DESIGN_H,
      cols: 6,
      rows: 6,
      bannerHeight: 0,
      safeBottom: 0,
    });
    assert.equal(layout.grass.h, 84);
    assert.equal(EMPTY_GRASS, 84);
    assert.ok(layout.pen.h >= 180);
    assert.ok(layout.paths.left.x + layout.paths.left.w <= layout.board.x + 1);
    assert.ok(layout.paths.right.x >= layout.board.x + layout.board.w - 1);
    assert.equal(layout.paths.left.y, layout.pen.h);
    assert.ok(layout.paths.top.y >= layout.toolbar.y + layout.toolbar.h - 1);
    assert.ok(layout.paths.bottom.y >= layout.board.y + layout.board.h - 1);
    assert.ok(layout.paths.bottom.y + layout.paths.bottom.h <= layout.grass.y + 1);
    assert.equal(overlaps(layout.toolbar, layout.paths.left), false);
    assert.equal(layout.boardOverlapsGrass, false);
    const bands = [layout.paths.left, layout.paths.right, layout.paths.top, layout.paths.bottom];
    for (let i = 0; i < bands.length; i += 1) {
      for (let j = i + 1; j < bands.length; j += 1) {
        assert.equal(overlaps(bands[i]!, bands[j]!), false);
      }
    }
  });

  it("fits a 9×9 board on portrait phones without hiding the pen", () => {
    for (const [screenW, screenH] of [
      [360, 640],
      [375, 667],
      [390, 844],
      [430, 932],
    ] as const) {
      const layout = layoutPlay({
        screenW,
        screenH,
        cols: 9,
        rows: 9,
        bannerHeight: 0,
        safeBottom: 0,
      });
      assert.equal(layout.boardOverlapsGrass, false, `${screenW}x${screenH}`);
      assert.equal(layout.buttonsInGrass, false, `${screenW}x${screenH}`);
      assert.ok(layout.pen.h >= 72, `${screenW}x${screenH} pen`);
      assert.ok(layout.toolbar.h >= 48, `${screenW}x${screenH} toolbar`);
      assert.ok(layout.cell >= 32, `${screenW}x${screenH} cell`);
      assert.ok(layout.board.y + layout.board.h <= layout.grass.y);
      assert.ok(layout.board.x >= 0 && layout.board.x + layout.board.w <= screenW);
      const bands = [layout.paths.left, layout.paths.right, layout.paths.top, layout.paths.bottom];
      for (let i = 0; i < bands.length; i += 1) {
        const band = bands[i]!;
        assert.ok(band.x >= -0.01 && band.y >= -0.01);
        assert.ok(band.x + band.w <= screenW + 0.01);
        assert.ok(band.y + band.h <= layout.grass.y + 0.01);
        for (let j = i + 1; j < bands.length; j += 1) {
          assert.equal(overlaps(band, bands[j]!), false);
        }
      }
    }
  });

  it("routes every facing along the lanes into an open gate", () => {
    const layout = layoutPlay({
      screenW: DESIGN_W,
      screenH: DESIGN_H,
      cols: 5,
      rows: 5,
      bannerHeight: 0,
      safeBottom: 0,
    });
    const dirs: Dir[] = ["U", "D", "L", "R"];
    for (const dir of dirs) {
      const points = homeWaypoints({
        dir,
        col: 2,
        row: 2,
        cell: layout.cell,
        board: layout.board,
        paths: layout.paths,
        pen: layout.pen,
      });
      assert.ok(points.length >= 3, dir);
      const end = points[points.length - 1]!;
      assert.ok(end.y > layout.pen.y && end.y < layout.pen.y + layout.pen.h, dir);
      for (let index = 1; index < points.length; index += 1) {
        const from = points[index - 1]!;
        const to = points[index]!;
        const dx = Math.abs(from.x - to.x);
        const dy = Math.abs(from.y - to.y);
        assert.ok(dx < 1 || dy < 1, `${dir} bends diagonally`);
        assert.ok(dx + dy > 1, dir);
        assert.ok(to.x >= 0 && to.x <= DESIGN_W && to.y >= 0 && to.y <= DESIGN_H, dir);
      }
    }
    const left = homeWaypoints({
      dir: "L",
      col: 4,
      row: 3,
      cell: layout.cell,
      board: layout.board,
      paths: layout.paths,
      pen: layout.pen,
    });
    assert.ok(left[1]!.x < left[0]!.x);
    assert.ok(Math.abs(left[1]!.x - (layout.paths.left.x + layout.paths.left.w / 2)) < 2);
    const right = homeWaypoints({
      dir: "R",
      col: 0,
      row: 1,
      cell: layout.cell,
      board: layout.board,
      paths: layout.paths,
      pen: layout.pen,
    });
    assert.ok(right[1]!.x > right[0]!.x);
    const down = homeWaypoints({
      dir: "D",
      col: 1,
      row: 0,
      cell: layout.cell,
      board: layout.board,
      paths: layout.paths,
      pen: layout.pen,
    });
    assert.ok(down.some((point) => point.y > down[0]!.y + layout.cell));
    const up = homeWaypoints({
      dir: "U",
      col: 4,
      row: 4,
      cell: layout.cell,
      board: layout.board,
      paths: layout.paths,
      pen: layout.pen,
    });
    assert.ok(up[1]!.y < up[0]!.y);
  });
});

describe("progress", () => {
  it("unlocks the next level only, remembers audio, and round-trips a resume", () => {
    const progress = new Progress(memoryStore());
    assert.equal(progress.isUnlocked(1), true);
    assert.equal(progress.isUnlocked(2), false);
    const saved = progress.load();
    saved.musicOn = false;
    saved.sfxOn = true;
    saved.resume = {
      levelId: 4,
      sheep: [{ id: "s1", r: 1, c: 1, dir: "L" }],
      rotatesLeft: 1,
      pen: ["s2"],
      undo: [{ sheep: [{ id: "s1", r: 1, c: 1, dir: "D" }, { id: "s2", r: 0, c: 0, dir: "U" }], rotatesLeft: 2, pen: [] }],
    };
    progress.save(saved);
    const again = new Progress(memoryStore(JSON.stringify(saved)));
    const loaded = again.load();
    assert.equal(loaded.musicOn, false);
    assert.equal(loaded.sfxOn, true);
    assert.equal(loaded.resume?.sheep[0]!.dir, "L");
    assert.equal(loaded.resume?.undo[0]!.rotatesLeft, 2);
    const after = again.onWin(4, 30);
    assert.equal(after.unlockedLevel, 5);
    assert.equal(after.clearCount, 1);
    assert.equal(after.resume, null);
    assert.equal(again.isUnlocked(5), true);
    assert.equal(again.isUnlocked(6), false);
    const done = again.onWin(30, 30);
    assert.equal(done.unlockedLevel, 30);
    assert.equal(done.clearCount, 2);
  });
});
