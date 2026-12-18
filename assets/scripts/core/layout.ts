/**
 * Portrait play layout: pen on top, toolbar under it, board in the band
 * below, dirt lanes on both sides, and a grass banner slot at the bottom.
 * Buttons live in the toolbar, never on the lanes or in the grass.
 * A failed banner keeps the empty pasture slot so the board is not pushed up.
 */

import type { Dir } from "./types";

export const MIN_CELL = 44;
export const DESIGN_W = 720;
export const DESIGN_H = 1280;
/** Empty pasture under the board. Half of the previous 168px slot. */
export const EMPTY_GRASS = 84;
export const LANE_W = 64;
export const TRACK_H = 32;

const PREF_PEN = 202;
const MIN_PEN = 96;
const PREF_TOOL = 76;
const MIN_TOOL = 56;
const PREF_MARGIN = 16;
const MIN_MARGIN = 8;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface PlayLayoutInput {
  screenW: number;
  screenH: number;
  cols: number;
  rows: number;
  /** Banner height in the same pixel space as the screen. 0 when the ad is absent or failed. */
  bannerHeight: number;
  safeBottom: number;
  /**
   * When true (default), a missing banner still reserves the empty pasture.
   * Turning this off collapses the grass and is only for comparison tests.
   */
  reserveEmptyGrass?: boolean;
}

export interface PlayPaths {
  left: Rect;
  right: Rect;
  top: Rect;
  bottom: Rect;
}

export interface PlayLayout {
  pen: Rect;
  toolbar: Rect;
  board: Rect;
  grass: Rect;
  /** Side lanes run from the pen gates down past the board. Top and bottom tracks join them. */
  paths: PlayPaths;
  cell: number;
  cellBelowMin: boolean;
  boardOverlapsGrass: boolean;
  buttonsInGrass: boolean;
}

export function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function layoutPlay(input: PlayLayoutInput): PlayLayout {
  const reserve = input.reserveEmptyGrass !== false;
  const banner = Math.max(0, input.bannerHeight);
  const safe = Math.max(0, input.safeBottom);
  const wanted = reserve ? Math.max(EMPTY_GRASS, banner + safe) : banner + safe;
  const grassH = Math.min(input.screenH, Math.max(0, wanted));
  const grass: Rect = {
    x: 0,
    y: input.screenH - grassH,
    w: input.screenW,
    h: grassH,
  };

  const attempts = [
    { pen: PREF_PEN, tool: PREF_TOOL, margin: PREF_MARGIN },
    { pen: 156, tool: MIN_TOOL, margin: MIN_MARGIN },
    { pen: MIN_PEN, tool: MIN_TOOL, margin: MIN_MARGIN },
    { pen: 0, tool: MIN_TOOL, margin: MIN_MARGIN },
    { pen: 0, tool: 0, margin: MIN_MARGIN },
  ];
  let packed = pack(input, attempts[0]!, grass);
  for (const attempt of attempts.slice(1)) {
    if (packed.cell >= MIN_CELL) break;
    const next = pack(input, attempt!, grass);
    // Width, not height, limits a phone. Cutting the pen further would
    // hide the fold without growing the cells, so stop there.
    if (next.cell <= packed.cell) break;
    packed = next;
  }

  return {
    pen: packed.pen,
    toolbar: packed.toolbar,
    board: packed.board,
    grass,
    paths: packed.paths,
    cell: packed.cell,
    cellBelowMin: packed.cell < MIN_CELL,
    boardOverlapsGrass: overlaps(packed.board, grass),
    buttonsInGrass: overlaps(packed.toolbar, grass),
  };
}

/**
 * Wide screens keep a full lane. Narrow phones slim the lane so a 9×9
 * cell stays as large as the width allows. 720-wide layout is unchanged.
 */
function laneWidth(screenW: number, margin: number, cols: number): number {
  const budget = Math.max(1, screenW - margin * 2);
  const floorLane = screenW < 520 ? 14 : 28;
  const targetCell = Math.min(36, Math.max(1, Math.floor(budget / cols)));
  const laneRoom = Math.floor((budget - targetCell * cols) / 2);
  return Math.max(floorLane, Math.min(LANE_W, Math.max(0, laneRoom)));
}

function pack(
  input: PlayLayoutInput,
  chrome: { pen: number; tool: number; margin: number },
  grass: Rect,
): { pen: Rect; toolbar: Rect; board: Rect; paths: PlayPaths; cell: number } {
  let penH = chrome.pen;
  let toolH = chrome.tool;
  const overhead = penH + toolH + TRACK_H * 2;
  if (overhead > grass.y) {
    let overflow = overhead - grass.y;
    const penCut = Math.min(penH, overflow);
    penH -= penCut;
    overflow -= penCut;
    toolH = Math.max(0, toolH - overflow);
  }
  const bandH = Math.max(0, grass.y - penH - toolH - TRACK_H * 2);
  const lane = laneWidth(input.screenW, chrome.margin, input.cols);
  const innerW = Math.max(1, input.screenW - chrome.margin * 2 - lane * 2);
  const raw = Math.floor(Math.min(innerW / input.cols, bandH / Math.max(1, input.rows)));
  const cell = Number.isFinite(raw) && raw > 0 ? raw : 0;
  const boardW = cell * input.cols;
  const boardH = cell * input.rows;
  const groupW = boardW + lane * 2;
  const groupX = Math.floor((input.screenW - groupW) / 2);
  const boardX = groupX + lane;
  const stackH = TRACK_H * 2 + boardH;
  const bandTop = penH + toolH;
  const free = Math.max(0, grass.y - bandTop - stackH);
  const topY = bandTop + Math.floor(free / 2);
  const boardY = topY + TRACK_H;
  const bottomY = boardY + boardH;
  const laneH = Math.max(0, bottomY + TRACK_H - penH);
  return {
    pen: { x: chrome.margin, y: 0, w: Math.max(0, input.screenW - chrome.margin * 2), h: penH },
    toolbar: { x: boardX, y: penH, w: boardW, h: toolH },
    board: { x: boardX, y: boardY, w: boardW, h: boardH },
    cell,
    paths: {
      // Side lanes own the four corners. Crossbars stop at the lane edges,
      // so the four rects share borders and never cover the same pixels.
      // Drawing each one as its own bordered round-rect used to stack two
      // roads on top of each other at every corner.
      left: { x: groupX, y: penH, w: lane, h: laneH },
      right: { x: boardX + boardW, y: penH, w: lane, h: laneH },
      top: { x: boardX, y: topY, w: boardW, h: TRACK_H },
      bottom: { x: boardX, y: bottomY, w: boardW, h: TRACK_H },
    },
  };
}

/**
 * Center of the sheep, in screen space, as it runs home.
 * The picture sits on the grass circle's center, so the path tracks that
 * same point: out along its facing, then up a side lane into a gate.
 * Every bend is a right angle so the run stays on the path.
 */
export function homeWaypoints(input: {
  dir: Dir;
  col: number;
  row: number;
  cell: number;
  board: Rect;
  paths: PlayPaths;
  pen: Rect;
}): Point[] {
  const start = {
    x: input.board.x + (input.col + 0.5) * input.cell,
    y: input.board.y + (input.row + 0.5) * input.cell,
  };
  const leftX = input.paths.left.x + input.paths.left.w / 2;
  const rightX = input.paths.right.x + input.paths.right.w / 2;
  const topY = input.paths.top.y + input.paths.top.h * 0.55;
  const bottomY = input.paths.bottom.y + input.paths.bottom.h * 0.5;
  const laneX = input.dir === "L" ? leftX : input.dir === "R" ? rightX : start.x <= input.board.x + input.board.w / 2 ? leftX : rightX;
  const door = laneX === leftX ? 1 : -1;
  const into = Math.min(86, Math.max(36, input.pen.h * 0.46));
  const insideY = input.pen.y + input.pen.h - into;
  const inside = { x: laneX + door * 26, y: insideY };
  const raw =
    input.dir === "U"
      ? [start, { x: start.x, y: topY }, { x: laneX, y: topY }, { x: laneX, y: insideY }, inside]
      : input.dir === "D"
        ? [start, { x: start.x, y: bottomY }, { x: laneX, y: bottomY }, { x: laneX, y: insideY }, inside]
        : [start, { x: laneX, y: start.y }, { x: laneX, y: insideY }, inside];
  return simplify(raw);
}

export function segmentDir(from: Point, to: Point): Dir {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? "L" : "R";
  return dy < 0 ? "U" : "D";
}

/**
 * The sprite facing `dir` looks along the segment. Screen y grows downward,
 * so U is decreasing y and D is increasing y. A zero-length segment is not a turn.
 */
export function facesTravel(dir: Dir, from: Point, to: Point): boolean {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return true;
  return segmentDir(from, to) === dir;
}

function simplify(points: Point[]): Point[] {
  const out: Point[] = [];
  for (const point of points) {
    const prev = out[out.length - 1];
    if (prev && Math.hypot(point.x - prev.x, point.y - prev.y) < 1) continue;
    const earlier = out[out.length - 2];
    if (prev && earlier && collinear(earlier, prev, point)) {
      out[out.length - 1] = point;
      continue;
    }
    out.push(point);
  }
  return out;
}

function collinear(a: Point, b: Point, c: Point): boolean {
  return (Math.abs(a.x - b.x) < 1 && Math.abs(b.x - c.x) < 1) || (Math.abs(a.y - b.y) < 1 && Math.abs(b.y - c.y) < 1);
}

/** Outer silhouette of the lane union, y-down. Pair with roadHole so the board stays open. */
export function roadOutline(paths: PlayPaths): Point[] {
  const left = paths.left;
  const right = paths.right;
  const top = paths.top;
  const bottom = paths.bottom;
  const x0 = left.x;
  const x1 = top.x;
  const x2 = top.x + top.w;
  const x3 = right.x + right.w;
  const y0 = Math.min(left.y, right.y);
  const y1 = top.y;
  const y4 = bottom.y + bottom.h;
  return [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x2, y: y1 },
    { x: x2, y: y0 },
    { x: x3, y: y0 },
    { x: x3, y: y4 },
    { x: x0, y: y4 },
  ];
}

/** The board-shaped hole inside the road outline. */
export function roadHole(paths: PlayPaths): Point[] {
  const top = paths.top;
  const bottom = paths.bottom;
  return [
    { x: top.x, y: top.y + top.h },
    { x: top.x + top.w, y: top.y + top.h },
    { x: top.x + top.w, y: bottom.y },
    { x: top.x, y: bottom.y },
  ];
}

export interface RoadPebble {
  x: number;
  y: number;
  r: number;
  light: boolean;
}

/** Edge pebbles and corner posts. They sit on the dirt, never on a second stroke. */
export function roadDecor(paths: PlayPaths): { pebbles: RoadPebble[]; posts: Point[] } {
  const pebbles: RoadPebble[] = [];
  const bands: Array<{ rect: Rect; vertical: boolean }> = [
    { rect: paths.left, vertical: true },
    { rect: paths.right, vertical: true },
    { rect: paths.top, vertical: false },
    { rect: paths.bottom, vertical: false },
  ];
  for (const band of bands) {
    const rect = band.rect;
    if (rect.w < 10 || rect.h < 10) continue;
    if (band.vertical) {
      const inset = Math.min(7, rect.w * 0.3);
      const xs = rect.w < 22 ? [rect.x + rect.w / 2] : [rect.x + inset, rect.x + rect.w - inset];
      for (const x of xs) {
        for (let y = rect.y + 16; y < rect.y + rect.h - 12; y += 20) {
          const wobble = ((Math.round(y) * 13) % 5) - 2;
          pebbles.push({ x: x + wobble * 0.35, y, r: 2.8 + ((Math.round(y) + Math.round(x)) % 3) * 0.45, light: Math.round(y) % 2 === 0 });
        }
      }
    } else {
      const inset = Math.min(6, rect.h * 0.3);
      const ys = rect.h < 20 ? [rect.y + rect.h / 2] : [rect.y + inset, rect.y + rect.h - inset];
      for (const y of ys) {
        for (let x = rect.x + 16; x < rect.x + rect.w - 12; x += 22) {
          const wobble = ((Math.round(x) * 17) % 5) - 2;
          pebbles.push({ x, y: y + wobble * 0.35, r: 2.6 + (Math.round(x) % 3) * 0.4, light: Math.round(x) % 2 === 0 });
        }
      }
    }
  }
  const left = paths.left;
  const right = paths.right;
  const bottom = paths.bottom;
  const posts: Point[] = [
    { x: left.x + 3, y: bottom.y + bottom.h - 5 },
    { x: right.x + right.w - 3, y: bottom.y + bottom.h - 5 },
    { x: left.x + 3, y: left.y + 8 },
    { x: right.x + right.w - 3, y: right.y + 8 },
  ];
  return { pebbles, posts };
}

/** Top-left y-down rect to Cocos center-origin y-up position. */
export function rectCenter(rect: Rect, screenW: number, screenH: number): { x: number; y: number } {
  return {
    x: rect.x + rect.w / 2 - screenW / 2,
    y: screenH / 2 - (rect.y + rect.h / 2),
  };
}
