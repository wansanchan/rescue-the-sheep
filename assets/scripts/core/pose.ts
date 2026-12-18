import type { Dir } from "./types";

export type Pose = "idle" | "run" | "happy" | "blocked";

export function textureKey(pose: Pose, dir: Dir): string {
  return `sheep_${pose}_${dir}`;
}

/**
 * Blocked feedback paints the blocked pose on top of the idle pose.
 * The idle bitmap stays mounted, so a blocked frame that is still decoding
 * cannot replace the visible sheep with an empty image.
 */
export function blockedOverlay(dir: Dir): { under: string; over: string; keepUnder: true } {
  return {
    under: textureKey("idle", dir),
    over: textureKey("blocked", dir),
    keepUnder: true,
  };
}
