/**
 * Portrait play layout: pen on top, toolbar under it, board centered
 * in the remaining band, grass banner slot at the bottom.
 * Buttons live in the toolbar, never in the grass.
 * A failed banner keeps the empty pasture slot so the board is not pushed up.
 */

export const MIN_CELL = 44;
export const DESIGN_W = 720;
export const DESIGN_H = 1280;
export const EMPTY_GRASS = 168;

const PREF_PEN = 118;
const MIN_PEN = 72;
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

export interface PlayLayout {
  pen: Rect;
  toolbar: Rect;
  board: Rect;
  grass: Rect;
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
    { pen: MIN_PEN, tool: MIN_TOOL, margin: MIN_MARGIN },
    { pen: 0, tool: MIN_TOOL, margin: MIN_MARGIN },
    { pen: 0, tool: 0, margin: MIN_MARGIN },
  ];
  let packed = squeeze(input, attempts[0]!, grass);
  for (const attempt of attempts.slice(1)) {
    if (packed.cell >= MIN_CELL) break;
    packed = squeeze(input, attempt!, grass);
  }

  return {
    pen: packed.pen,
    toolbar: packed.toolbar,
    board: packed.board,
    grass,
    cell: packed.cell,
    cellBelowMin: packed.cell < MIN_CELL,
    boardOverlapsGrass: overlaps(packed.board, grass),
    buttonsInGrass: overlaps(packed.toolbar, grass),
  };
}

function squeeze(
  input: PlayLayoutInput,
  chrome: { pen: number; tool: number; margin: number },
  grass: Rect,
): { pen: Rect; toolbar: Rect; board: Rect; cell: number } {
  let penH = chrome.pen;
  let toolH = chrome.tool;
  if (penH + toolH > grass.y) {
    const overflow = penH + toolH - grass.y;
    const toolCut = Math.min(toolH, overflow);
    toolH -= toolCut;
    penH = Math.max(0, penH - (overflow - toolCut));
  }
  const bandTop = penH + toolH;
  const bandH = Math.max(0, grass.y - bandTop);
  const innerW = Math.max(1, input.screenW - chrome.margin * 2);
  const gap = Math.min(MIN_MARGIN, bandH);
  const raw = Math.floor(Math.min(innerW / input.cols, (bandH - gap) / input.rows));
  const cell = Number.isFinite(raw) && raw > 0 ? raw : 0;
  const boardW = cell * input.cols;
  const boardH = cell * input.rows;
  const boardX = Math.floor((input.screenW - boardW) / 2);
  const free = Math.max(0, bandH - boardH);
  const board: Rect = {
    x: boardX,
    y: bandTop + Math.floor(free / 2),
    w: boardW,
    h: boardH,
  };
  return {
    pen: { x: chrome.margin, y: 0, w: Math.max(0, input.screenW - chrome.margin * 2), h: penH },
    toolbar: {
      x: chrome.margin,
      y: penH,
      w: Math.max(0, input.screenW - chrome.margin * 2),
      h: toolH,
    },
    board,
    cell,
  };
}

/** Top-left y-down rect to Cocos center-origin y-up position. */
export function rectCenter(rect: Rect, screenW: number, screenH: number): { x: number; y: number } {
  return {
    x: rect.x + rect.w / 2 - screenW / 2,
    y: screenH / 2 - (rect.y + rect.h / 2),
  };
}
