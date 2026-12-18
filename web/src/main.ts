import levels from "../../assets/resources/levels/levels.json";
import baaUrl from "../../assets/resources/audio/baa.wav";
import baaSoftUrl from "../../assets/resources/audio/baa-soft.wav";
import bgmUrl from "../../assets/resources/audio/bgm.wav";
import enterUrl from "../../assets/resources/audio/enter.wav";
import successUrl from "../../assets/resources/audio/success.wav";
import tapUrl from "../../assets/resources/audio/tap.wav";
import trotUrl from "../../assets/resources/audio/trot.wav";
import whooshUrl from "../../assets/resources/audio/whoosh.wav";
import { COPY, HEALTH_LINES, ICON, levelTitle, rotateLabel } from "../../assets/scripts/core/copy";
import { iconSvg, toneForIcon } from "../../assets/scripts/core/icons";
import { obstacleKind, parseLevelPack } from "../../assets/scripts/core/level";
import { homeWaypoints, layoutPlay, roadDecor, roadOutline, segmentDir, type PlayLayout, type Point, type Rect } from "../../assets/scripts/core/layout";
import { textureKey } from "../../assets/scripts/core/pose";
import { Progress, type KeyValueStore, type ResumeState } from "../../assets/scripts/core/progress";
import { showRotateButton } from "../../assets/scripts/core/rules";
import { RunSet } from "../../assets/scripts/core/runs";
import { Session } from "../../assets/scripts/core/session";
import type { Dir, LevelDef, Sheep } from "../../assets/scripts/core/types";

const pack = parseLevelPack(levels);
const progress = new Progress(browserStore());
const runs = new RunSet();

const textureUrl: Record<string, string> = Object.fromEntries(
  Object.entries(
    import.meta.glob("../../assets/resources/textures/*.png", {
      eager: true,
      import: "default",
      query: "?url",
    }),
  ).map(([path, url]) => [path.split("/").pop()?.replace(/\.png$/, "") ?? path, url as string]),
);

const clips: Record<string, string> = {
  baa: baaUrl,
  "baa-soft": baaSoftUrl,
  bgm: bgmUrl,
  enter: enterUrl,
  success: successUrl,
  tap: tapUrl,
  trot: trotUrl,
  whoosh: whooshUrl,
};

const bitmaps = new Map<string, CanvasImageSource>();

interface SheepDebug {
  travel: string[];
  marks: Array<{ id: string; dir: string; x: number; y: number }>;
  frames: number[];
  peak: number;
}

declare global {
  interface Window {
    __sheep?: SheepDebug;
  }
}

const debugOn = new URLSearchParams(location.search).has("debug");
if (debugOn) window.__sheep = { travel: [], marks: [], frames: [], peak: 0 };

type Screen = "title" | "select" | "play" | "settings";

interface SheepWidget {
  id: string;
  button: HTMLButtonElement;
  dir: Dir;
  pose: "idle" | "blocked";
  blockUntil: number;
  turnedUntil: number;
  x: number;
  y: number;
  w: number;
  h: number;
  phase: number;
  selected: boolean;
}

interface Runner {
  id: string;
  sheep: Sheep;
  points: Point[];
  durations: number[];
  total: number;
  elapsed: number;
  last: number;
  seg: number;
  dir: Dir;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Puff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  alive: boolean;
}

const app = document.querySelector<HTMLElement>("#app");
if (!app) throw new Error("missing #app");

let audio: PastureAudio;
let screen: Screen = "title";
let session: Session | null = null;
let level: LevelDef | null = null;
let sawLeave = false;
let sawRotate = false;
let modal: "win" | "stuck" | null = null;
let winTimer = 0;
let celebrated = false;
let cachedSafe = -1;

let stage: HTMLDivElement | null = null;
let staticCanvas: HTMLCanvasElement | null = null;
let actorCanvas: HTMLCanvasElement | null = null;
let staticCtx: CanvasRenderingContext2D | null = null;
let actorCtx: CanvasRenderingContext2D | null = null;
let actors: HTMLDivElement | null = null;
let hud: HTMLDivElement | null = null;
let penEl: HTMLDivElement | null = null;
let penTitle: HTMLDivElement | null = null;
let penFaces: HTMLDivElement | null = null;
let fenceRow: HTMLDivElement | null = null;
let toolbarEl: HTMLDivElement | null = null;
let hintEl: HTMLDivElement | null = null;
let fingerEl: HTMLImageElement | null = null;
let chipEl: HTMLButtonElement | null = null;
let modalEl: HTMLDivElement | null = null;
let layout: PlayLayout | null = null;
let staticKey = "";
let toolbarKey = "";
let fenceClosed = false;
let mountedLevel = 0;
let raf = 0;
let loopGen = 0;
let drawStamp = 0;

const widgets = new Map<string, SheepWidget>();
const runners: Runner[] = [];
const boardDraw: SheepWidget[] = [];
const puffs: Puff[] = Array.from({ length: 24 }, () => ({
  x: 0,
  y: 0,
  vx: 0,
  vy: 0,
  life: 0,
  max: 1,
  alive: false,
}));

document.addEventListener("pointerdown", () => audio.unlock(), { once: true });
document.addEventListener("contextmenu", (event) => event.preventDefault());
lockViewport();
window.addEventListener("resize", () => {
  if (screen === "play") ensurePlay();
});

class PastureAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private bgmSource: AudioBufferSourceNode | null = null;
  private readonly buffers = new Map<string, AudioBuffer>();
  private unlocked = false;
  private musicOn = true;
  private sfxOn = true;
  private bgmPlaying = false;
  private voices = 0;

  constructor() {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(this.ctx.destination);
    this.bgmGain = this.ctx.createGain();
    this.bgmGain.gain.value = 0;
    this.bgmGain.connect(this.ctx.destination);
    void this.decodeAll();
  }

  unlock(): void {
    this.unlocked = true;
    if (this.ctx?.state === "suspended") void this.ctx.resume();
    this.sync(progress.load());
  }

  sync(data: { musicOn: boolean; sfxOn: boolean }): void {
    this.musicOn = data.musicOn;
    this.sfxOn = data.sfxOn;
    if (!this.unlocked || !this.ctx) return;
    if (data.musicOn) this.ensureBgm();
    else this.stopBgm();
  }

  tap(): void {
    this.play("tap", 0.45);
  }

  baa(soft: boolean): void {
    const rate = 0.94 + Math.random() * 0.12;
    this.play(soft ? "baa-soft" : "baa", soft ? 0.28 : 0.46, rate);
  }

  whoosh(): void {
    this.play("whoosh", 0.4);
  }

  trot(): void {
    this.play("trot", 0.36);
  }

  enter(): void {
    this.play("enter", 0.42, 0.98 + Math.random() * 0.06);
  }

  success(): void {
    this.play("success", 0.5);
  }

  private play(name: string, volume: number, rate = 1): void {
    if (!this.sfxOn || !this.ctx || !this.master) return;
    const buffer = this.buffers.get(name);
    if (!buffer || this.voices >= 6) return;
    if (this.ctx.state === "suspended") void this.ctx.resume();
    const src = this.ctx.createBufferSource();
    src.playbackRate.value = rate;
    const gain = this.ctx.createGain();
    gain.gain.value = volume / (1 + this.voices * 0.45);
    src.buffer = buffer;
    src.connect(gain);
    gain.connect(this.master);
    this.voices += 1;
    src.onended = () => {
      this.voices = Math.max(0, this.voices - 1);
    };
    src.start();
  }

  private ensureBgm(): void {
    if (!this.musicOn || !this.ctx || !this.bgmGain || this.bgmPlaying) return;
    const buffer = this.buffers.get("bgm");
    if (!buffer) return;
    if (this.ctx.state === "suspended") void this.ctx.resume();
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.connect(this.bgmGain);
    try {
      src.start();
    } catch {
      return;
    }
    this.bgmSource = src;
    this.bgmPlaying = true;
    this.bgmGain.gain.value = 0.35;
  }

  private stopBgm(): void {
    if (this.bgmGain) this.bgmGain.gain.value = 0;
    if (this.bgmSource) {
      try {
        this.bgmSource.stop();
      } catch {
        /* already stopped */
      }
    }
    this.bgmSource = null;
    this.bgmPlaying = false;
  }

  private async decodeAll(): Promise<void> {
    if (!this.ctx) return;
    await Promise.all(
      Object.entries(clips).map(async ([name, url]) => {
        try {
          const response = await fetch(url);
          const data = await response.arrayBuffer();
          const buffer = await this.ctx!.decodeAudioData(data.slice(0));
          this.buffers.set(name, buffer);
        } catch {
          /* keep the rest of the clips */
        }
      }),
    );
    if (this.unlocked) this.sync(progress.load());
  }
}

function render(): void {
  if (screen !== "play") {
    teardownPlay();
    app!.replaceChildren();
    if (screen === "title") drawTitle();
    else if (screen === "select") drawSelect();
    else drawSettings();
  } else {
    ensurePlay();
  }
  audio.sync(progress.load());
}

function drawTitle(): void {
  const data = progress.load();
  const page = column("home");
  const main = document.createElement("div");
  main.className = "title-main";
  const stack = document.createElement("div");
  stack.className = "stack";
  stack.append(action(ICON.start, "", () => openSelect(), COPY.start, { hero: true }));
  if (data.resume || data.unlockedLevel > 1 || data.clearCount > 0) {
    stack.append(action(ICON.continue, "", () => continueGame(), COPY.continue));
  }
  stack.append(action(ICON.settings, "", () => {
    screen = "settings";
    render();
  }, COPY.settings));
  main.append(hero(), heading(COPY.title), stack);
  page.append(main, healthFooter());
  app!.append(page);
}

function drawSettings(): void {
  const data = progress.load();
  const page = column();
  page.append(heading(COPY.settings));
  const stack = document.createElement("div");
  stack.className = "stack";
  stack.append(action(data.musicOn ? ICON.musicOn : ICON.musicOff, "", () => {
    const next = progress.load();
    next.musicOn = !next.musicOn;
    progress.save(next);
    render();
  }, `${COPY.music} ${data.musicOn ? COPY.on : COPY.off}`, { muted: !data.musicOn }));
  stack.append(action(data.sfxOn ? ICON.sfxOn : ICON.sfxOff, "", () => {
    const next = progress.load();
    next.sfxOn = !next.sfxOn;
    progress.save(next);
    render();
  }, `${COPY.sfx} ${data.sfxOn ? COPY.on : COPY.off}`, { muted: !data.sfxOn }));
  stack.append(action(ICON.back, "", () => {
    screen = "title";
    render();
  }, COPY.back));
  page.append(stack);
  app!.append(page);
}

function drawSelect(): void {
  const page = document.createElement("div");
  page.className = "select-screen";
  const row = document.createElement("div");
  row.className = "select-head";
  const back = action(ICON.back, "back", () => {
    screen = "title";
    render();
  }, COPY.back);
  row.append(back, heading(COPY.title));
  const grid = document.createElement("div");
  grid.className = "grid";
  for (const item of pack.levels) {
    const unlocked = progress.isUnlocked(item.id);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "kid tone-sun";
    button.textContent = unlocked ? String(item.id) : "·";
    button.disabled = !unlocked;
    button.setAttribute("aria-label", unlocked ? levelTitle(item.id) : `${levelTitle(item.id)} ${COPY.locked}`);
    if (unlocked) {
      button.addEventListener("click", () => {
        audio.tap();
        playLevel(item.id);
      });
    }
    grid.append(button);
  }
  page.append(row, grid);
  app!.append(page);
}

function teardownPlay(): void {
  stopLoop();
  window.clearTimeout(winTimer);
  runners.length = 0;
  runs.clear();
  widgets.clear();
  for (const puff of puffs) puff.alive = false;
  stage = null;
  staticCanvas = null;
  actorCanvas = null;
  staticCtx = null;
  actorCtx = null;
  actors = null;
  hud = null;
  penEl = null;
  penTitle = null;
  penFaces = null;
  fenceRow = null;
  toolbarEl = null;
  hintEl = null;
  fingerEl = null;
  chipEl = null;
  modalEl = null;
  layout = null;
  staticKey = "";
  toolbarKey = "";
  fenceClosed = false;
  mountedLevel = 0;
  drawStamp = 0;
}

function ensurePlay(): void {
  if (!session || !level) return;
  const view = viewport();
  if (!stage) mountShell(view);
  if (!stage || !staticCtx || !actorCtx || !actors || !hud) return;
  stage.style.width = `${view.w}px`;
  stage.style.height = `${view.h}px`;
  stage.style.top = `${view.top}px`;
  if (mountedLevel !== level.id) {
    mountedLevel = level.id;
    clearActors();
    toolbarKey = "";
  }
  const key = `${level.id}:${view.w}x${view.h}:${view.top}`;
  if (staticKey !== key) {
    staticKey = key;
    layout = layoutPlay({
      screenW: view.w,
      screenH: view.h,
      cols: level.width,
      rows: level.height,
      bannerHeight: 0,
      safeBottom: safeBottom(),
    });
    resizeCanvases(view);
    drawStatic();
    buildPen();
    for (const runner of runners) retarget(runner);
    toolbarKey = "";
  }
  syncBoard();
  syncPen();
  syncFence(celebrated && session.isWin());
  syncToolbar();
  syncCoach();
  startLoop();
}

function mountShell(view: { w: number; h: number; top: number }): void {
  const root = document.createElement("div");
  root.className = "stage";
  root.style.width = `${view.w}px`;
  root.style.height = `${view.h}px`;
  root.style.top = `${view.top}px`;
  const board = document.createElement("canvas");
  board.className = "board-canvas";
  const actor = document.createElement("canvas");
  actor.className = "actor-canvas";
  const hit = document.createElement("div");
  hit.className = "actors";
  const overlay = document.createElement("div");
  overlay.className = "hud";
  const hint = document.createElement("div");
  hint.className = "hint";
  hint.hidden = true;
  const finger = document.createElement("img");
  finger.className = "finger";
  finger.alt = "";
  finger.src = textureUrl.finger ?? "";
  finger.hidden = true;
  const chip = document.createElement("button");
  chip.type = "button";
  chip.className = "chip kid tone-sun";
  chip.innerHTML = iconSvg(ICON.rotate);
  chip.setAttribute("aria-label", COPY.tryRotate);
  chip.hidden = true;
  chip.addEventListener("click", (event) => {
    event.stopPropagation();
    audio.tap();
    onRotate();
  });
  overlay.append(hint, finger, chip);
  root.append(board, actor, hit, overlay);
  app!.replaceChildren(root);
  stage = root;
  staticCanvas = board;
  actorCanvas = actor;
  staticCtx = board.getContext("2d", { alpha: true });
  actorCtx = actor.getContext("2d", { alpha: true });
  actors = hit;
  hud = overlay;
  hintEl = hint;
  fingerEl = finger;
  chipEl = chip;
}

function clearActors(): void {
  runners.length = 0;
  runs.clear();
  for (const widget of widgets.values()) widget.button.remove();
  widgets.clear();
  for (const puff of puffs) puff.alive = false;
}

function resizeCanvases(view: { w: number; h: number }): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  for (const canvas of [staticCanvas, actorCanvas]) {
    if (!canvas) continue;
    canvas.width = Math.max(1, Math.round(view.w * dpr));
    canvas.height = Math.max(1, Math.round(view.h * dpr));
    canvas.style.width = `${view.w}px`;
    canvas.style.height = `${view.h}px`;
  }
}

function drawStatic(): void {
  if (!staticCtx || !staticCanvas || !layout || !level) return;
  const ctx = staticCtx;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, staticCanvas.width, staticCanvas.height);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = true;
  drawGrassBand(ctx, layout.grass);
  drawRoads(ctx, layout.paths);
  const board = layout.board;
  ctx.save();
  ctx.shadowColor = "#c4843e";
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 10;
  const plate = ctx.createLinearGradient(0, board.y, 0, board.y + board.h);
  plate.addColorStop(0, "#f6d7a4");
  plate.addColorStop(1, "#e7bc78");
  ctx.fillStyle = plate;
  roundPath(ctx, board.x, board.y, board.w, board.h, 28);
  ctx.fill();
  ctx.restore();
  const grass = bitmaps.get("grass_cell");
  ctx.save();
  roundPath(ctx, board.x, board.y, board.w, board.h, 28);
  ctx.clip();
  const cell = layout.cell;
  for (let r = 0; r < level.height; r += 1) {
    for (let c = 0; c < level.width; c += 1) {
      const x = board.x + c * cell + 4;
      const y = board.y + r * cell + 4;
      const w = cell - 8;
      const h = cell - 8;
      ctx.save();
      roundPath(ctx, x, y, w, h, 18);
      ctx.clip();
      if (grass) ctx.drawImage(grass, x, y, w, h);
      else {
        ctx.fillStyle = "#b7e48c";
        ctx.fillRect(x, y, w, h);
      }
      if ((r + c) % 2 === 1) {
        ctx.fillStyle = "rgba(0,0,0,0.04)";
        ctx.fillRect(x, y, w, h);
      }
      ctx.restore();
      if ((r + c) % 5 === 0) {
        ctx.strokeStyle = "rgba(255,255,255,0.45)";
        ctx.lineWidth = 2;
        roundPath(ctx, x + 1, y + 1, w - 2, h - 2, 16);
        ctx.stroke();
      }
    }
  }
  for (const obstacle of level.obstacles) {
    const kind = obstacleKind(obstacle);
    const bmp = bitmaps.get(kind === "hay" ? "obstacle_hay" : "obstacle_rock");
    const box = cellBox(obstacle.c, obstacle.r, cell, 6);
    if (bmp) ctx.drawImage(bmp, board.x + box.x, board.y + box.y, box.w, box.h);
  }
  ctx.restore();
}

function drawGrassBand(ctx: CanvasRenderingContext2D, rect: Rect): void {
  if (rect.h <= 0 || rect.w <= 0) return;
  const gradient = ctx.createLinearGradient(0, rect.y, 0, rect.y + rect.h);
  gradient.addColorStop(0, "#b6e58a");
  gradient.addColorStop(1, "#6fbe52");
  ctx.fillStyle = gradient;
  roundPath(ctx, rect.x, rect.y, rect.w, rect.h, 22);
  ctx.fill();
  const dots = [
    { x: 0.12, y: 0.42, color: "#fff", radius: 3 },
    { x: 0.28, y: 0.68, color: "#ffe27a", radius: 5 },
    { x: 0.46, y: 0.38, color: "#fff", radius: 3 },
    { x: 0.63, y: 0.64, color: "#ffb0c4", radius: 5 },
    { x: 0.82, y: 0.46, color: "#fff", radius: 3 },
  ];
  for (const dot of dots) {
    ctx.fillStyle = dot.color;
    ctx.beginPath();
    ctx.arc(rect.x + rect.w * dot.x, rect.y + rect.h * dot.y, dot.radius, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawRoads(ctx: CanvasRenderingContext2D, paths: PlayLayout["paths"]): void {
  const outline = roadOutline(paths);
  ctx.beginPath();
  outline.forEach((point, index) => (index === 0 ? ctx.moveTo(point.x, point.y) : ctx.lineTo(point.x, point.y)));
  ctx.closePath();
  ctx.strokeStyle = "#8ed07a";
  ctx.lineWidth = 12;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.stroke();
  for (const band of [paths.left, paths.right, paths.top, paths.bottom]) {
    if (band.w <= 0 || band.h <= 0) continue;
    ctx.fillStyle = "#f3d7ae";
    ctx.fillRect(band.x, band.y, band.w, band.h);
    const mx = Math.min(band.w * 0.22, 10);
    const my = Math.min(band.h * 0.22, 8);
    if (band.w - mx * 2 >= 6 && band.h - my * 2 >= 6) {
      ctx.fillStyle = "#f8e6c4";
      ctx.fillRect(band.x + mx, band.y + my, band.w - mx * 2, band.h - my * 2);
    }
  }
  const decor = roadDecor(paths);
  for (const pebble of decor.pebbles) {
    ctx.fillStyle = pebble.light ? "#e7c89a" : "#c49a62";
    ctx.beginPath();
    ctx.arc(pebble.x, pebble.y, pebble.r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const post of decor.posts) {
    ctx.fillStyle = "#c4894a";
    ctx.beginPath();
    ctx.arc(post.x, post.y, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function buildPen(): void {
  if (!hud || !layout || !stage) return;
  penEl?.remove();
  const pen = document.createElement("div");
  pen.className = "panel pen";
  place(pen, layout.pen);
  const title = document.createElement("div");
  title.className = "pen-title";
  const faces = document.createElement("div");
  faces.className = "pen-row";
  const fence = document.createElement("div");
  fence.className = "fence-row";
  pen.append(title, faces, fence);
  stage.insertBefore(pen, actorCanvas);
  penEl = pen;
  penTitle = title;
  penFaces = faces;
  fenceRow = fence;
  fenceClosed = false;
}

function fillFence(closed: boolean): void {
  if (!fenceRow || !penEl || !layout) return;
  fenceClosed = closed;
  fenceRow.replaceChildren();
  const railH = Math.max(52, Math.round(layout.pen.h * 0.4));
  fenceRow.style.height = `${railH}px`;
  penEl.style.paddingBottom = `${Math.max(36, railH - 14)}px`;
  const panelW = railH * 0.72;
  const step = panelW * 0.78;
  const foot = 367 / 512;
  const draw = panelW / foot;
  const leftGate = layout.paths.left.x + layout.paths.left.w / 2 - layout.pen.x;
  const rightGate = layout.paths.right.x + layout.paths.right.w / 2 - layout.pen.x;
  const gateW = layout.paths.left.w * 0.9;
  const holeAt = (center: number) =>
    Math.abs(center - leftGate) < step * 0.48 || Math.abs(center - rightGate) < step * 0.48;
  if (!closed) {
    for (const gate of [leftGate, rightGate]) {
      const mouth = document.createElement("div");
      mouth.className = "gate-mouth";
      mouth.style.left = `${gate - gateW / 2}px`;
      mouth.style.width = `${gateW}px`;
      fenceRow.append(mouth);
    }
  }
  const penImage = textureUrl.pen ?? "";
  for (let x = -panelW * 0.35; x < layout.pen.w - panelW * 0.2; x += step) {
    const center = x + panelW / 2;
    const hole = holeAt(center);
    if (hole && !closed) continue;
    const img = document.createElement("img");
    img.className = hole ? "fence-panel shut" : "fence-panel";
    img.alt = "";
    img.src = penImage;
    img.decoding = "sync";
    img.style.left = `${center - draw / 2}px`;
    img.style.width = `${draw}px`;
    img.style.height = `${draw}px`;
    img.style.bottom = `${-(1 - foot) * draw}px`;
    fenceRow.append(img);
  }
}

function syncFence(closed: boolean): void {
  if (!fenceRow) return;
  if (fenceClosed === closed && fenceRow.childElementCount > 0) return;
  fillFence(closed);
}

function syncPen(): void {
  if (!penTitle || !penFaces || !session || !level) return;
  const arrived = runs.arrived(session.pen);
  penTitle.textContent = `${levelTitle(level.id)} · ${COPY.pen} ${arrived.length}`;
  const shown = arrived.slice(-6);
  const key = shown.join(",");
  if (penFaces.dataset.key === key) return;
  penFaces.dataset.key = key;
  penFaces.replaceChildren();
  shown.forEach((id, index) => {
    const face = document.createElement("img");
    face.className = index === shown.length - 1 ? "face newest" : "face";
    face.alt = "";
    face.src = textureUrl.sheep_happy_D ?? "";
    face.decoding = "sync";
    face.title = id;
    penFaces!.append(face);
  });
}

function syncToolbar(): void {
  if (!hud || !layout || !session || !level) return;
  const audioState = progress.load();
  const muted = !audioState.musicOn && !audioState.sfxOn;
  const rotate = showRotateButton(level.maxRotates, session.rotatesLeft);
  const key = `${level.id}:${layout.toolbar.x},${layout.toolbar.y},${layout.toolbar.w}x${layout.toolbar.h}:${session.rotatesLeft}:${muted}:${rotate}`;
  if (toolbarKey === key && toolbarEl) return;
  toolbarKey = key;
  toolbarEl?.remove();
  const bar = document.createElement("div");
  bar.className = "panel toolbar";
  place(bar, layout.toolbar);
  const buttons: Array<{ icon: string; label: string; count?: number; muted?: boolean; run: () => void }> = [
    { icon: ICON.undo, label: COPY.undo, run: onUndo },
    { icon: ICON.reset, label: COPY.reset, run: onReset },
  ];
  if (rotate) buttons.push({ icon: ICON.rotate, label: rotateLabel(session.rotatesLeft), count: session.rotatesLeft, run: onRotate });
  buttons.push(
    { icon: ICON.back, label: COPY.back, run: () => { screen = "select"; render(); } },
    { icon: muted ? ICON.soundOff : ICON.soundOn, label: muted ? COPY.sound : COPY.mute, muted, run: onMute },
  );
  const gap = 8;
  const size = Math.max(36, Math.min(56, Math.floor((layout.toolbar.w - gap * (buttons.length - 1)) / buttons.length)));
  for (const item of buttons) {
    const button = document.createElement("button");
    button.type = "button";
    paintButton(button, item.icon, { muted: item.muted });
    button.setAttribute("aria-label", item.label);
    button.style.width = `${size}px`;
    button.style.height = `${size}px`;
    button.style.minWidth = `${size}px`;
    button.style.minHeight = `${size}px`;
    if (item.count !== undefined) {
      const badge = document.createElement("i");
      badge.className = "count";
      badge.textContent = String(item.count);
      button.append(badge);
    }
    button.addEventListener("click", () => {
      audio.tap();
      item.run();
    });
    bar.append(button);
  }
  hud.append(bar);
  toolbarEl = bar;
}

function syncBoard(): void {
  if (!actors || !layout || !session) return;
  const live = new Set(session.sheep.map((sheep) => sheep.id));
  for (const [id, widget] of widgets) {
    if (!live.has(id)) {
      widget.button.remove();
      widgets.delete(id);
    }
  }
  for (const sheep of session.sheep) {
    let widget = widgets.get(sheep.id);
    if (!widget) {
      widget = createSheep(sheep);
      widgets.set(sheep.id, widget);
      actors.append(widget.button);
    }
    const box = sheepBox(sheep.c, sheep.r, layout.cell);
    widget.dir = sheep.dir;
    widget.x = layout.board.x + box.x;
    widget.y = layout.board.y + box.y;
    widget.w = box.w;
    widget.h = box.h;
    widget.selected = session.selectedId === sheep.id;
    widget.button.classList.toggle("selected", widget.selected);
    widget.button.setAttribute("aria-label", `${sheep.id} ${facing(sheep.dir)}`);
    widget.button.dataset.pose = widget.pose;
    placeButton(widget);
  }
}

function createSheep(sheep: Sheep): SheepWidget {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "sheep";
  button.dataset.pose = "idle";
  button.addEventListener("click", () => onTap(sheep.id));
  const box = sheepBox(sheep.c, sheep.r, layout?.cell ?? 1);
  const widget: SheepWidget = {
    id: sheep.id,
    button,
    dir: sheep.dir,
    pose: "idle",
    blockUntil: 0,
    turnedUntil: 0,
    x: (layout?.board.x ?? 0) + box.x,
    y: (layout?.board.y ?? 0) + box.y,
    w: box.w,
    h: box.h,
    phase: ((sheep.r * 5 + sheep.c * 3) % 8) * 0.12,
    selected: false,
  };
  placeButton(widget);
  return widget;
}

function placeButton(widget: SheepWidget): void {
  widget.button.style.width = `${Math.round(widget.w)}px`;
  widget.button.style.height = `${Math.round(widget.h)}px`;
  widget.button.style.transform = `translate3d(${Math.round(widget.x)}px,${Math.round(widget.y)}px,0)`;
}

function syncCoach(): void {
  if (!session || !level || !layout || !hintEl || !fingerEl || !chipEl) return;
  if (modal === null && runs.size === 0 && !session.busy && !celebrated && session.isStuck()) modal = "stuck";
  let text = "";
  let top = 0;
  if (level.tutorial && !sawLeave) {
    text = COPY.level1Hint;
    const below = layout.board.y + layout.board.h;
    const room = Math.max(0, layout.grass.y - below);
    top = below + Math.max(4, (room - 32) / 2);
  } else if (level.rotateTutorial && !sawRotate) {
    text = COPY.rotateTutorial;
    top = Math.max(layout.toolbar.y + layout.toolbar.h, layout.board.y - 28);
  } else if (session.suggestRotate() && !modal && runs.size === 0) {
    text = COPY.tryRotate;
    top = Math.max(layout.toolbar.y + layout.toolbar.h, layout.board.y - 28);
  }
  hintEl.hidden = text === "";
  hintEl.textContent = text;
  if (text) hintEl.style.top = `${top}px`;
  const target = level.tutorial && !sawLeave ? session.sheep.find((sheep) => session!.canLeave(sheep.id)) : undefined;
  if (!target) fingerEl.hidden = true;
  else {
    fingerEl.hidden = false;
    const box = sheepBox(target.c, target.r, layout.cell);
    const size = Math.min(68, layout.cell * 0.7);
    fingerEl.style.width = `${size}px`;
    fingerEl.style.height = `${size}px`;
    fingerEl.style.left = `${layout.board.x + box.x + box.w * 0.55 - size * 0.78}px`;
    fingerEl.style.top = `${layout.board.y + box.y + box.h * 0.48 - size * 0.82}px`;
  }
  const selected = session.selectedId && showRotateButton(level.maxRotates, session.rotatesLeft)
    ? session.sheep.find((sheep) => sheep.id === session?.selectedId)
    : undefined;
  if (!selected) chipEl.hidden = true;
  else {
    chipEl.hidden = false;
    chipEl.setAttribute("aria-label", rotateLabel(session.rotatesLeft));
    const box = sheepBox(selected.c, selected.r, layout.cell);
    chipEl.style.left = `${layout.board.x + box.x + box.w - 18}px`;
    chipEl.style.top = `${layout.board.y + box.y - 10}px`;
  }
  syncModal();
}

function syncModal(): void {
  if (!hud) return;
  if (!modal) {
    modalEl?.remove();
    modalEl = null;
    return;
  }
  if (modalEl?.dataset.kind === modal) return;
  modalEl?.remove();
  modalEl = drawModal(modal);
  hud.append(modalEl);
}

function drawModal(kind: "win" | "stuck"): HTMLDivElement {
  const overlay = document.createElement("div");
  overlay.className = "modal";
  overlay.dataset.kind = kind;
  const sheet = document.createElement("div");
  sheet.className = "sheet";
  const title = document.createElement("h2");
  title.textContent = kind === "win" ? COPY.win : COPY.stuck;
  sheet.append(title);
  if (kind === "win") {
    const hasNext = level !== null && level.id < pack.levels.length;
    sheet.append(action(hasNext ? ICON.next : ICON.home, "", () => {
      modal = null;
      if (!level || !hasNext) {
        screen = "select";
        render();
        return;
      }
      playLevel(level.id + 1);
    }, hasNext ? COPY.next : COPY.backToSelect));
    sheet.append(action(ICON.replay, "", () => {
      modal = null;
      onReset();
    }, COPY.replay));
  } else {
    sheet.append(action(ICON.undo, "", () => onUndo(), COPY.undo));
    sheet.append(action(ICON.reset, "", () => {
      modal = null;
      onReset();
    }, COPY.reset));
  }
  overlay.append(sheet);
  overlay.addEventListener("click", (event) => event.stopPropagation());
  return overlay;
}

function onTap(id: string): void {
  if (!session || session.busy || runs.has(id)) return;
  const result = session.tap(id);
  if (result.kind === "ignored") return;
  if (result.kind === "blocked") {
    audio.baa(true);
    const widget = widgets.get(id);
    if (widget) {
      widget.pose = "blocked";
      widget.blockUntil = performance.now() + 280;
      widget.button.dataset.pose = "blocked";
      widget.button.classList.add("is-blocked");
      const bubble = document.createElement("span");
      bubble.className = "bubble";
      bubble.textContent = "嗯？";
      widget.button.append(bubble);
      window.setTimeout(() => bubble.remove(), 700);
    }
    syncCoach();
    return;
  }
  if (!runs.start(id)) return;
  sawLeave = true;
  audio.baa(false);
  audio.trot();
  startRunner(result.sheep);
  syncBoard();
  syncPen();
  syncCoach();
  persist();
}

function startRunner(sheep: Sheep): void {
  if (!layout) return;
  const box = sheepBox(sheep.c, sheep.r, layout.cell);
  const points = homeWaypoints({
    dir: sheep.dir,
    col: sheep.c,
    row: sheep.r,
    cell: layout.cell,
    board: layout.board,
    paths: layout.paths,
    pen: layout.pen,
  });
  const durations: number[] = [];
  const total = bake(points, durations);
  const dir = points.length > 1 ? segmentDir(points[0]!, points[1]!) : sheep.dir;
  const foot = points[0] ?? {
    x: layout.board.x + box.x + box.w / 2,
    y: layout.board.y + box.y + box.h / 2,
  };
  const runner: Runner = {
    id: sheep.id,
    sheep,
    points,
    durations,
    total,
    elapsed: 0,
    last: performance.now(),
    seg: 0,
    dir,
    x: foot.x - box.w / 2,
    y: foot.y - box.h / 2,
    w: box.w,
    h: box.h,
  };
  runners.push(runner);
  noteTravel(runner, foot.x, foot.y);
  spawnPuffs(foot.x, foot.y, dir);
}

function retarget(runner: Runner): void {
  if (!layout) return;
  const fraction = runner.total > 0 ? runner.elapsed / runner.total : 0;
  runner.points = homeWaypoints({
    dir: runner.sheep.dir,
    col: runner.sheep.c,
    row: runner.sheep.r,
    cell: layout.cell,
    board: layout.board,
    paths: layout.paths,
    pen: layout.pen,
  });
  runner.total = bake(runner.points, runner.durations);
  runner.elapsed = Math.min(runner.total, fraction * runner.total);
  runner.seg = -1;
  const box = sheepBox(runner.sheep.c, runner.sheep.r, layout.cell);
  runner.w = box.w;
  runner.h = box.h;
}

function bake(points: Point[], durations: number[]): number {
  durations.length = 0;
  let total = 0;
  for (let index = 0; index < points.length - 1; index += 1) {
    const from = points[index]!;
    const to = points[index + 1]!;
    const dist = Math.hypot(to.x - from.x, to.y - from.y);
    const ms = Math.max(170, (dist / 240) * 1000);
    durations.push(ms);
    total += ms;
  }
  return total;
}

function noteTravel(runner: Runner, x: number, y: number): void {
  const probe = window.__sheep;
  if (!probe) return;
  if (probe.travel.length < 80) probe.travel.push(`${runner.id}:${runner.dir}`);
  if (probe.marks.length < 80) probe.marks.push({ id: runner.id, dir: runner.dir, x, y });
}

function stepRunner(runner: Runner, now: number): boolean {
  const dt = runner.last ? Math.min(34, now - runner.last) : 16;
  runner.last = now;
  runner.elapsed += dt;
  if (runner.total <= 0 || runner.elapsed >= runner.total) {
    runs.finish(runner.id);
    return true;
  }
  let acc = 0;
  let seg = 0;
  const durations = runner.durations;
  while (seg < durations.length && acc + durations[seg]! <= runner.elapsed) {
    acc += durations[seg]!;
    seg += 1;
  }
  const span = durations[seg] ?? 1;
  const t = span > 0 ? (runner.elapsed - acc) / span : 1;
  const from = runner.points[seg]!;
  const to = runner.points[seg + 1] ?? from;
  const footX = from.x + (to.x - from.x) * t;
  const footY = from.y + (to.y - from.y) * t;
  runner.x = footX - runner.w / 2;
  runner.y = footY - runner.h / 2;
  const dir = segmentDir(from, to);
  if (dir !== runner.dir || seg !== runner.seg) {
    const changed = dir !== runner.dir;
    runner.dir = dir;
    runner.seg = seg;
    if (changed) {
      noteTravel(runner, from.x, from.y);
      spawnPuffs(from.x, from.y, dir);
    }
  }
  return false;
}

function spawnPuffs(x: number, y: number, dir: Dir): void {
  const kick = dir === "U" ? { x: 0, y: 80 } : dir === "D" ? { x: 0, y: -80 } : dir === "L" ? { x: 80, y: -10 } : { x: -80, y: -10 };
  let spawned = 0;
  for (const puff of puffs) {
    if (puff.alive) continue;
    const side = spawned % 2 === 0 ? -8 : 8;
    puff.x = x + (dir === "U" || dir === "D" ? side : 0);
    puff.y = y - 8 + (dir === "L" || dir === "R" ? side : 0);
    puff.vx = kick.x;
    puff.vy = kick.y;
    puff.life = 0;
    puff.max = 420;
    puff.alive = true;
    spawned += 1;
    if (spawned === 3) break;
  }
}

function startLoop(): void {
  if (raf) return;
  const gen = loopGen;
  const tick = (now: number) => {
    if (gen !== loopGen) return;
    stepFrame(now);
    if (gen !== loopGen) {
      raf = 0;
      return;
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
}

function stopLoop(): void {
  loopGen += 1;
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
}

function stepFrame(now: number): void {
  if (!actorCtx || !actorCanvas || !layout || !session || screen !== "play") return;
  const raw = drawStamp ? now - drawStamp : 16;
  const dt = Math.min(34, raw);
  drawStamp = now;
  if (debugOn && runners.length && window.__sheep && window.__sheep.frames.length < 600) {
    window.__sheep.frames.push(raw);
    window.__sheep.peak = Math.max(window.__sheep.peak, runners.length);
  }
  let arrived = false;
  for (let index = runners.length - 1; index >= 0; index -= 1) {
    const runner = runners[index]!;
    if (stepRunner(runner, now)) {
      audio.enter();
      runners.splice(index, 1);
      arrived = true;
    }
  }
  for (const widget of widgets.values()) {
    if (widget.pose === "blocked" && now >= widget.blockUntil) {
      widget.pose = "idle";
      widget.button.dataset.pose = "idle";
      widget.button.classList.remove("is-blocked");
    }
  }
  if (arrived && session) {
    syncPen();
    if (session.isWin() && runs.readyToCelebrate(true)) celebrate();
    else {
      persist();
      syncCoach();
    }
  }
  drawActors(now, dt);
}

function drawActors(now: number, dt: number): void {
  const ctx = actorCtx;
  const canvas = actorCanvas;
  if (!ctx || !canvas) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.globalAlpha = 1;
  for (const puff of puffs) {
    if (!puff.alive) continue;
    puff.life += dt;
    if (puff.life >= puff.max) {
      puff.alive = false;
      continue;
    }
    const k = puff.life / puff.max;
    puff.x += (puff.vx * dt) / 1000;
    puff.y += (puff.vy * dt) / 1000;
    ctx.globalAlpha = 0.8 * (1 - k);
    ctx.fillStyle = "#fff8e8";
    ctx.beginPath();
    ctx.arc(puff.x, puff.y, 5 + k * 7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  let count = 0;
  for (const widget of widgets.values()) boardDraw[count++] = widget;
  boardDraw.length = count;
  boardDraw.sort(byWidgetY);
  for (const widget of boardDraw) paintSheep(ctx, widget.dir, widget.pose, widget.x, widget.y, widget.w, widget.h, now, widget.phase, widget.selected, widget.turnedUntil);
  runners.sort(byRunnerY);
  for (const runner of runners) paintSheep(ctx, runner.dir, "run", runner.x, runner.y, runner.w, runner.h, now, 0, false, 0);
}

function byWidgetY(a: SheepWidget, b: SheepWidget): number {
  return a.y - b.y;
}

function byRunnerY(a: Runner, b: Runner): number {
  return a.y - b.y;
}

function paintSheep(
  ctx: CanvasRenderingContext2D,
  dir: Dir,
  pose: "idle" | "blocked" | "run",
  x: number,
  y: number,
  w: number,
  h: number,
  now: number,
  phase: number,
  selected: boolean,
  turnedUntil: number,
): void {
  const idle = bitmaps.get(textureKey("idle", dir));
  const cover = pose === "idle" ? undefined : bitmaps.get(textureKey(pose, dir));
  if (!idle && !cover) return;
  const footX = x + w / 2;
  const footY = y + h;
  ctx.fillStyle = selected ? "rgba(255, 214, 90, 0.45)" : "rgba(60, 90, 30, 0.16)";
  ctx.beginPath();
  ctx.ellipse(footX, footY - 2, w * 0.28, Math.max(3, h * 0.08), 0, 0, Math.PI * 2);
  ctx.fill();
  const rect = artRect(x, y, w, h);
  const originX = rect.x + rect.w / 2;
  const originY = rect.y + rect.h * 0.5;
  let shift = 0;
  let rot = 0;
  let squash = 1;
  if (pose === "run") rot = Math.sin(now / 70) * 0.09;
  else if (pose === "blocked") shift = Math.sin(now / 28) * 7;
  else {
    const wobble = Math.sin((now / 1000 + phase) * ((Math.PI * 2) / 2.8));
    if (dir === "L") rot = wobble * -0.18;
    else if (dir === "R") rot = wobble * 0.18;
    else squash = 1 - Math.max(0, wobble) * 0.05;
  }
  if (now < turnedUntil) rot += Math.sin((turnedUntil - now) / 50) * 0.25;
  ctx.save();
  ctx.translate(originX + shift, originY);
  ctx.rotate(rot);
  ctx.scale(1, squash);
  ctx.translate(-originX, -originY);
  if (idle) ctx.drawImage(idle, rect.x, rect.y, rect.w, rect.h);
  if (cover) ctx.drawImage(cover, rect.x, rect.y, rect.w, rect.h);
  ctx.restore();
}

function artRect(x: number, y: number, w: number, h: number): Rect {
  const aw = w * 1.62;
  const ah = h * 1.62;
  return { x: x + w / 2 - aw / 2, y: y + h / 2 - ah / 2, w: aw, h: ah };
}

function celebrate(): void {
  if (celebrated || !session || !level || !runs.readyToCelebrate(session.isWin())) return;
  celebrated = true;
  session.setBusy(true);
  progress.onWin(level.id, pack.levels.length);
  audio.success();
  syncPen();
  syncFence(true);
  winTimer = window.setTimeout(() => {
    if (screen !== "play" || !session?.isWin()) {
      session?.setBusy(false);
      return;
    }
    session.setBusy(false);
    modal = "win";
    syncModal();
  }, 680);
}

function onRotate(): void {
  if (!session || session.busy) return;
  const result = session.rotate();
  if (!result.ok || !session.selectedId) return;
  sawRotate = true;
  const id = session.selectedId;
  const sheep = session.sheep.find((item) => item.id === id);
  const widget = id ? widgets.get(id) : undefined;
  if (widget && sheep) {
    widget.dir = sheep.dir;
    widget.turnedUntil = performance.now() + 320;
    widget.button.setAttribute("aria-label", `${sheep.id} ${facing(sheep.dir)}`);
  }
  audio.whoosh();
  persist();
  syncToolbar();
  syncCoach();
}

function onUndo(): void {
  if (!session || session.busy || !session.undo()) return;
  modal = null;
  window.clearTimeout(winTimer);
  celebrated = false;
  const onBoard = new Set(session.sheep.map((sheep) => sheep.id));
  const cancel = new Set(runs.reconcile(onBoard, session.pen));
  if (cancel.size) {
    for (let index = runners.length - 1; index >= 0; index -= 1) {
      if (cancel.has(runners[index]!.id)) runners.splice(index, 1);
    }
  }
  syncBoard();
  syncPen();
  syncFence(false);
  syncToolbar();
  syncCoach();
  persist();
}

function onReset(): void {
  if (!session || session.busy) return;
  window.clearTimeout(winTimer);
  runners.length = 0;
  runs.clear();
  for (const puff of puffs) puff.alive = false;
  session.reset();
  sawLeave = false;
  sawRotate = false;
  modal = null;
  celebrated = false;
  for (const widget of widgets.values()) widget.button.remove();
  widgets.clear();
  persist();
  syncBoard();
  syncPen();
  syncFence(false);
  syncToolbar();
  syncCoach();
}

function onMute(): void {
  const data = progress.load();
  const hearing = data.musicOn || data.sfxOn;
  data.musicOn = !hearing;
  data.sfxOn = !hearing;
  progress.save(data);
  audio.sync(data);
  if (screen === "play") syncToolbar();
  else render();
}

function playLevel(id: number, resume?: ResumeState): void {
  const next = pack.levels.find((item) => item.id === id);
  if (!next || !progress.isUnlocked(id)) {
    screen = "select";
    render();
    return;
  }
  window.clearTimeout(winTimer);
  level = next;
  session = new Session(next);
  sawLeave = false;
  sawRotate = false;
  modal = null;
  celebrated = false;
  if (resume && resumeFits(next, resume)) {
    session.restore(
      { sheep: resume.sheep, rotatesLeft: resume.rotatesLeft, pen: resume.pen },
      resume.undo,
    );
    sawLeave = resume.pen.length > 0;
    sawRotate = resume.rotatesLeft < next.maxRotates;
  }
  screen = "play";
  persist();
  render();
}

function continueGame(): void {
  const data = progress.load();
  if (data.resume && progress.isUnlocked(data.resume.levelId)) {
    playLevel(data.resume.levelId, data.resume);
    return;
  }
  playLevel(Math.min(data.unlockedLevel, pack.levels.length));
}

function openSelect(): void {
  screen = "select";
  render();
}

function resumeFits(current: LevelDef, resume: ResumeState): boolean {
  if (resume.levelId !== current.id) return false;
  const ids = new Set(current.sheep.map((sheep) => sheep.id));
  if (resume.sheep.length + resume.pen.length !== current.sheep.length) return false;
  const seen = new Set<string>();
  for (const sheep of resume.sheep) {
    if (!ids.has(sheep.id) || seen.has(sheep.id)) return false;
    if (sheep.r < 0 || sheep.c < 0 || sheep.r >= current.height || sheep.c >= current.width) return false;
    seen.add(sheep.id);
  }
  for (const id of resume.pen) {
    if (!ids.has(id) || seen.has(id)) return false;
    seen.add(id);
  }
  return seen.size === ids.size;
}

function persist(): void {
  if (!session || !level || session.isWin()) return;
  const data = progress.load();
  data.resume = {
    levelId: level.id,
    sheep: session.sheep.map((sheep) => ({ ...sheep })),
    rotatesLeft: session.rotatesLeft,
    pen: session.pen.slice(),
    undo: session.exportHistory(),
  };
  progress.save(data);
}

function safeInset(edge: "top" | "bottom" | "left" | "right"): number {
  const probe = document.createElement("div");
  probe.style.cssText = `position:fixed;visibility:hidden;padding-${edge}:env(safe-area-inset-${edge})`;
  document.body.append(probe);
  const value = Number.parseFloat(getComputedStyle(probe).getPropertyValue(`padding-${edge}`)) || 0;
  probe.remove();
  return value;
}

function safeBottom(): number {
  if (cachedSafe >= 0) return cachedSafe;
  cachedSafe = safeInset("bottom");
  return cachedSafe;
}

function viewport(): { w: number; h: number; top: number } {
  const top = safeInset("top");
  const left = safeInset("left");
  const right = safeInset("right");
  return {
    w: Math.max(1, window.innerWidth - left - right),
    h: Math.max(1, window.innerHeight - top),
    top,
  };
}

/** Stop pinch-zoom, double-tap zoom, and page dragging without eating a single tap. */
function lockViewport(): void {
  const stop = (event: Event) => event.preventDefault();
  for (const name of ["gesturestart", "gesturechange", "gestureend"]) {
    document.addEventListener(name, stop, { passive: false });
  }
  document.addEventListener("touchmove", (event) => {
    if (event.cancelable) event.preventDefault();
  }, { passive: false });
  let lastTap = 0;
  document.addEventListener("touchend", (event) => {
    const now = performance.now();
    if (now - lastTap < 280 && event.cancelable) event.preventDefault();
    lastTap = now;
  }, { passive: false });
  document.addEventListener("wheel", (event) => {
    if (event.ctrlKey) event.preventDefault();
  }, { passive: false });
  document.addEventListener("dblclick", (event) => event.preventDefault());
}

function cellBox(c: number, r: number, cell: number, inset: number): Rect {
  return { x: c * cell + inset / 2, y: r * cell + inset / 2, w: cell - inset, h: cell - inset };
}

/** Hit target on the grass circle, so the picture's center is the tile's center. */
function sheepBox(c: number, r: number, cell: number): Rect {
  const size = Math.round(Math.min(Math.max(8, cell - 8), 112));
  return {
    x: c * cell + (cell - size) / 2,
    y: r * cell + (cell - size) / 2,
    w: size,
    h: size,
  };
}

function roundPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const width = Math.max(0, w);
  const height = Math.max(0, h);
  const radius = Math.max(0, Math.min(r, width / 2, height / 2));
  ctx.beginPath();
  const path = ctx as CanvasRenderingContext2D & {
    roundRect?: (rx: number, ry: number, rw: number, rh: number, rr: number) => void;
  };
  if (path.roundRect) path.roundRect(x, y, width, height, radius);
  else ctx.rect(x, y, width, height);
}

function place(node: HTMLElement, rect: Rect): void {
  node.style.left = `${rect.x}px`;
  node.style.top = `${rect.y}px`;
  node.style.width = `${rect.w}px`;
  node.style.height = `${rect.h}px`;
}

function column(kind = ""): HTMLElement {
  const page = document.createElement("div");
  page.className = kind ? `title-screen ${kind}` : "title-screen";
  return page;
}

function heading(text: string): HTMLElement {
  const node = document.createElement("h1");
  node.textContent = text;
  return node;
}

function hero(): HTMLElement {
  const node = document.createElement("div");
  node.className = "hero";
  const picture = document.createElement("img");
  picture.alt = "";
  picture.src = textureUrl.sheep_happy_D ?? textureUrl.sheep_idle_D ?? "";
  node.append(picture);
  return node;
}

function healthFooter(): HTMLElement {
  const foot = document.createElement("footer");
  foot.className = "health-foot";
  const age = document.createElement("p");
  age.className = "age-line";
  age.textContent = COPY.ageLine;
  const title = document.createElement("p");
  title.className = "health-title";
  title.textContent = COPY.healthTitle;
  foot.append(age, title);
  for (const line of HEALTH_LINES) {
    const row = document.createElement("p");
    row.textContent = line;
    foot.append(row);
  }
  return foot;
}

function paintButton(
  button: HTMLButtonElement,
  icon: string,
  opts?: { extra?: string; hero?: boolean; muted?: boolean },
): void {
  const classes = ["kid", `tone-${toneForIcon(icon)}`];
  if (opts?.hero) classes.push("hero-play");
  if (opts?.muted) classes.push("is-muted");
  if (opts?.extra) classes.push(opts.extra);
  button.className = classes.join(" ");
  button.innerHTML = iconSvg(icon);
}

function action(
  icon: string,
  extra: string,
  run: () => void,
  label: string,
  opts?: { hero?: boolean; muted?: boolean },
): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  paintButton(button, icon, { extra, hero: opts?.hero, muted: opts?.muted });
  button.setAttribute("aria-label", label);
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    audio.unlock();
    audio.tap();
    run();
  });
  return button;
}

function facing(dir: Dir): string {
  return { U: "朝上", D: "朝下", L: "朝左", R: "朝右" }[dir];
}

function browserStore(): KeyValueStore {
  return {
    get(key) {
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem(key, value);
      } catch {
        /* private mode */
      }
    },
  };
}

async function warmTextures(): Promise<void> {
  await Promise.all(
    Object.entries(textureUrl).map(async ([name, url]) => {
      try {
        const img = new Image();
        img.decoding = "async";
        img.src = url;
        await img.decode().catch(() => undefined);
        if (!img.complete || img.naturalWidth === 0) {
          await new Promise<void>((resolve) => {
            img.onload = () => resolve();
            img.onerror = () => resolve();
          });
        }
        try {
          bitmaps.set(name, await createImageBitmap(img));
        } catch {
          if (img.naturalWidth > 0) bitmaps.set(name, img);
        }
      } catch {
        /* this texture stays absent; idle art still covers a sheep */
      }
    }),
  );
}

audio = new PastureAudio();
void warmTextures().then(() => {
  document.documentElement.dataset.assets = "ready";
  if (screen === "play") drawStatic();
});
render();
