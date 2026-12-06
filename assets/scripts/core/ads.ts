/**
 * WeChat official traffic-main hooks only.
 * Empty or TODO ad unit ids are placeholders: nothing is created and nothing is shown.
 * A failed banner leaves the empty pasture. A failed interstitial never blocks 下一关.
 */

export const MIN_BANNER_REFRESH_MS = 30_000;

export interface AdUnitConfig {
  bannerAdUnitId: string;
  interstitialAdUnitId: string;
  bannerRefreshIntervalMs: number;
}

export class AdConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AdConfigError";
  }
}

export function defaultAdConfig(): AdUnitConfig {
  return {
    bannerAdUnitId: "",
    interstitialAdUnitId: "",
    bannerRefreshIntervalMs: MIN_BANNER_REFRESH_MS,
  };
}

export function isPlaceholderAdUnit(id: string): boolean {
  const trimmed = id.trim();
  return trimmed.length === 0 || trimmed === "TODO" || trimmed.startsWith("TODO:");
}

export function parseAdConfig(raw: unknown): AdUnitConfig {
  const base = defaultAdConfig();
  if (!raw || typeof raw !== "object") return base;
  const row = raw as Record<string, unknown>;
  const banner = typeof row.bannerAdUnitId === "string" ? row.bannerAdUnitId : base.bannerAdUnitId;
  const interstitial =
    typeof row.interstitialAdUnitId === "string" ? row.interstitialAdUnitId : base.interstitialAdUnitId;
  const interval =
    typeof row.bannerRefreshIntervalMs === "number"
      ? row.bannerRefreshIntervalMs
      : base.bannerRefreshIntervalMs;
  const config = {
    bannerAdUnitId: banner,
    interstitialAdUnitId: interstitial,
    bannerRefreshIntervalMs: interval,
  };
  assertAdConfig(config);
  return config;
}

export function assertAdConfig(config: AdUnitConfig): void {
  if (
    !Number.isFinite(config.bannerRefreshIntervalMs) ||
    config.bannerRefreshIntervalMs < MIN_BANNER_REFRESH_MS
  ) {
    throw new AdConfigError(
      `banner refresh interval must be >= ${MIN_BANNER_REFRESH_MS}ms`,
    );
  }
}

export interface BannerSize {
  width: number;
  height: number;
}

export interface BannerHandle {
  style: { left: number; top: number; width: number; height?: number; realHeight?: number };
  onResize(cb: (size: BannerSize) => void): void;
  onError(cb: (err: unknown) => void): void;
  onLoad(cb: () => void): void;
  show(): Promise<void>;
  hide(): void;
  destroy(): void;
}

export interface InterstitialHandle {
  load(): Promise<void>;
  show(): Promise<void>;
  destroy(): void;
  onError(cb: (err: unknown) => void): void;
}

export interface WxAdFactory {
  createBannerAd(opts: {
    adUnitId: string;
    style: { left: number; top: number; width: number };
  }): BannerHandle;
  createInterstitialAd(opts: { adUnitId: string }): InterstitialHandle;
}

export interface ScreenMetrics {
  screenWidth: number;
  screenHeight: number;
}

export type GrassNotice =
  | { kind: "empty" }
  | { kind: "banner"; heightPx: number; widthPx: number };

export interface Scheduler {
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(handle: unknown): void;
}

const defaultScheduler: Scheduler = {
  setInterval: (fn, ms) => setInterval(fn, ms),
  clearInterval: (handle) => clearInterval(handle as ReturnType<typeof setInterval>),
};

export interface TrafficMainOptions {
  config: AdUnitConfig;
  factory: WxAdFactory | null;
  screen: ScreenMetrics;
  onGrass: (notice: GrassNotice) => void;
  scheduler?: Scheduler;
  /** How long to wait for interstitial show() before treating it as a silent failure. */
  showTimeoutMs?: number;
  /** Safe-area inset already expressed in screen pixels. Added on top of the banner height. */
  safeBottomPx?: number;
}

export interface InterstitialOutcome {
  proceeded: true;
  interstitial: "shown" | "skipped" | "failed";
}

/**
 * Every 5th successful clear, when the player leaves the success sheet for the next level.
 * Clears 5, 10, 15… qualify. Zero does not. Replay is not this path.
 */
export function shouldOfferInterstitial(successfulClears: number): boolean {
  return successfulClears > 0 && successfulClears % 5 === 0;
}

export class TrafficMainAds {
  private banner: BannerHandle | null = null;
  private timer: unknown = null;
  private readonly config: AdUnitConfig;
  private readonly factory: WxAdFactory | null;
  private readonly screen: ScreenMetrics;
  private readonly onGrass: (notice: GrassNotice) => void;
  private readonly scheduler: Scheduler;
  private readonly showTimeoutMs: number;
  readonly safeBottomPx: number;
  /** Layout code must not move the board on failure. This stays 0. */
  boardOffsetY = 0;
  bannerCreates = 0;
  interstitialShows = 0;

  constructor(options: TrafficMainOptions) {
    assertAdConfig(options.config);
    this.config = options.config;
    this.factory = options.factory;
    this.screen = options.screen;
    this.onGrass = options.onGrass;
    this.scheduler = options.scheduler ?? defaultScheduler;
    this.showTimeoutMs = options.showTimeoutMs ?? 4000;
    this.safeBottomPx = Math.max(0, options.safeBottomPx ?? 0);
  }

  mountBanner(): void {
    this.destroyBanner();
    if (!this.factory || isPlaceholderAdUnit(this.config.bannerAdUnitId)) {
      this.onGrass({ kind: "empty" });
      return;
    }
    const width = bannerWidth(this.screen.screenWidth);
    let created: BannerHandle;
    try {
      created = this.factory.createBannerAd({
        adUnitId: this.config.bannerAdUnitId,
        style: {
          left: Math.max(0, Math.floor((this.screen.screenWidth - width) / 2)),
          top: this.screen.screenHeight,
          width,
        },
      });
    } catch {
      this.failBanner();
      return;
    }
    this.bannerCreates += 1;
    this.banner = created;
    let failed = false;
    created.onError(() => {
      failed = true;
      this.failBanner();
    });
    if (failed || this.banner !== created) return;
    created.onResize((size) => {
      if (this.banner !== created) return;
      const height = Math.max(0, size?.height ?? created.style.realHeight ?? created.style.height ?? 0);
      const reportedWidth = Math.max(0, size?.width ?? width);
      if (height > 0) {
        created.style.top = Math.max(0, this.screen.screenHeight - height);
        created.style.width = reportedWidth;
      }
      this.onGrass({ kind: "banner", heightPx: height, widthPx: reportedWidth });
    });
    if (this.banner !== created) return;
    created.onLoad(() => {
      if (this.banner !== created) return;
      void created.show().catch(() => this.failBanner());
    });
    if (this.banner !== created) return;
    this.timer = this.scheduler.setInterval(() => {
      this.mountBanner();
    }, this.config.bannerRefreshIntervalMs);
  }

  destroyBanner(): void {
    if (this.timer !== null) {
      this.scheduler.clearInterval(this.timer);
      this.timer = null;
    }
    if (this.banner) {
      try {
        this.banner.hide();
        this.banner.destroy();
      } catch {
        /* already gone */
      }
      this.banner = null;
    }
  }

  private failBanner(): void {
    this.destroyBanner();
    this.boardOffsetY = 0;
    this.onGrass({ kind: "empty" });
  }

  /**
   * Called only after the player has already pressed 下一关 and the sheet is closing.
   * Always returns proceeded: true.
   */
  async onLeaveSuccess(successfulClears: number): Promise<InterstitialOutcome> {
    if (!shouldOfferInterstitial(successfulClears)) {
      return { proceeded: true, interstitial: "skipped" };
    }
    if (!this.factory || isPlaceholderAdUnit(this.config.interstitialAdUnitId)) {
      return { proceeded: true, interstitial: "skipped" };
    }
    let ad: InterstitialHandle;
    try {
      ad = this.factory.createInterstitialAd({ adUnitId: this.config.interstitialAdUnitId });
    } catch {
      return { proceeded: true, interstitial: "failed" };
    }
    try {
      ad.onError(() => undefined);
      this.interstitialShows += 1;
      await Promise.race([
        ad.show(),
        new Promise<void>((_resolve, reject) => {
          setTimeout(() => reject(new Error("interstitial timeout")), this.showTimeoutMs);
        }),
      ]);
      return { proceeded: true, interstitial: "shown" };
    } catch {
      return { proceeded: true, interstitial: "failed" };
    } finally {
      try {
        ad.destroy();
      } catch {
        /* ignore */
      }
    }
  }
}

export function bannerWidth(screenWidth: number): number {
  if (screenWidth <= 0) return 300;
  if (screenWidth < 300) return screenWidth;
  return screenWidth;
}

/** Grass slot in screen pixels: empty pasture, or banner plus safe area. */
export function requiredGrassPx(notice: GrassNotice, safeBottomPx: number, emptyPx: number): number {
  if (notice.kind === "empty") return emptyPx;
  return Math.max(emptyPx, notice.heightPx + Math.max(0, safeBottomPx));
}
