import { sys } from "cc";
import type { KeyValueStore } from "../core/progress";
import type { BannerHandle, BannerSize, InterstitialHandle, ScreenMetrics, WxAdFactory } from "../core/ads";

interface WxBanner {
  style: BannerHandle["style"];
  onResize?: (cb: (size: BannerSize) => void) => void;
  onError?: (cb: (err: unknown) => void) => void;
  onLoad?: (cb: () => void) => void;
  show?: () => Promise<void> | void;
  hide?: () => void;
  destroy?: () => void;
}

interface WxInterstitial {
  load?: () => Promise<void> | void;
  show?: () => Promise<void> | void;
  destroy?: () => void;
  onError?: (cb: (err: unknown) => void) => void;
  onLoad?: (cb: () => void) => void;
}

interface WxLike {
  createBannerAd?: (opts: {
    adUnitId: string;
    style: { left: number; top: number; width: number };
  }) => WxBanner;
  createInterstitialAd?: (opts: { adUnitId: string }) => WxInterstitial;
  getSystemInfoSync?: () => {
    screenWidth: number;
    screenHeight: number;
    safeArea?: { bottom: number };
  };
}

function wxGlobal(): WxLike | null {
  const host = globalThis as { wx?: WxLike };
  return host.wx ?? null;
}

export function wechatScreen(): ScreenMetrics {
  const wx = wxGlobal();
  const info = wx?.getSystemInfoSync?.();
  if (info && info.screenWidth > 0 && info.screenHeight > 0) {
    return { screenWidth: info.screenWidth, screenHeight: info.screenHeight };
  }
  return { screenWidth: 375, screenHeight: 667 };
}

export function wechatSafeBottomPx(): number {
  const info = wxGlobal()?.getSystemInfoSync?.();
  if (!info) return 0;
  const bottom = info.safeArea?.bottom ?? info.screenHeight;
  return Math.max(0, info.screenHeight - bottom);
}

/** Official traffic-main components only. Returns null outside the WeChat runtime. */
export function wechatAdFactory(): WxAdFactory | null {
  const wx = wxGlobal();
  if (!wx?.createBannerAd || !wx.createInterstitialAd) return null;
  return {
    createBannerAd: (opts) => wrapBanner(wx.createBannerAd!(opts)),
    createInterstitialAd: (opts) => wrapInterstitial(wx.createInterstitialAd!(opts)),
  };
}

function wrapBanner(ad: WxBanner): BannerHandle {
  return {
    style: ad.style,
    onResize: (cb) => ad.onResize?.(cb),
    onError: (cb) => ad.onError?.(cb),
    onLoad: (cb) => ad.onLoad?.(cb),
    show: async () => {
      await ad.show?.();
    },
    hide: () => ad.hide?.(),
    destroy: () => ad.destroy?.(),
  };
}

function wrapInterstitial(ad: WxInterstitial): InterstitialHandle {
  return {
    onError: (cb) => ad.onError?.(cb),
    load: async () => {
      await ad.load?.();
    },
    show: async () => {
      try {
        await ad.load?.();
      } catch {
        /* show() below is the attempt that counts; a load miss still falls through */
      }
      await ad.show?.();
    },
    destroy: () => ad.destroy?.(),
  };
}

export function cocosStore(): KeyValueStore {
  return {
    get: (key) => {
      try {
        const value = sys.localStorage.getItem(key);
        return value == null || value === "" ? null : value;
      } catch {
        return null;
      }
    },
    set: (key, value) => {
      try {
        sys.localStorage.setItem(key, value);
      } catch {
        /* storage can be unavailable in a locked webview */
      }
    },
  };
}
