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
import { obstacleKind, parseLevelPack } from "../../assets/scripts/core/level";
import { homeWaypoints, layoutPlay, roadDecor, roadOutline, segmentDir, type PlayLayout, type Point, type Rect } from "../../assets/scripts/core/layout";
import { Progress, type KeyValueStore, type ResumeState } from "../../assets/scripts/core/progress";
import { showRotateButton } from "../../assets/scripts/core/rules";
import { Session } from "../../assets/scripts/core/session";
import type { Dir, LevelDef, Sheep } from "../../assets/scripts/core/types";

const pack = parseLevelPack(levels);
const progress = new Progress(browserStore());
let audio: PastureAudio;

const textureUrl: Record<string, string> = Object.fromEntries(
  Object.entries(
    import.meta.glob("../../assets/resources/textures/*.png", {
      eager: true,
      import: "default",
      query: "?url",
    }),
  ).map(([path, url]) => [path.split("/").pop()?.replace(/\.png$/, "") ?? path, url as string]),
);

type Screen = "advice" | "title" | "select" | "play" | "settings";

const app = document.querySelector<HTMLElement>("#app");
if (!app) throw new Error("missing #app");

let screen: Screen = "advice";
let session: Session | null = null;
let level: LevelDef | null = null;
let sawLeave = false;
let sawRotate = false;
let leaving: { id: string; dir: Dir } | null = null;
let shaking: string | null = null;
let turnedId: string | null = null;
let modal: "win" | "stuck" | null = null;
let cancelRun: (() => void) | null = null;
let winTimer = 0;
let celebrated = false;
let justHome = false;

lockViewport();
document.addEventListener("pointerdown", () => audio.unlock(), { once: true });
window.addEventListener("resize", () => {
  if (!leaving) render();
});

function render(): void {
  if (screen !== "play" && (leaving || cancelRun)) {
    cancelRun?.();
    cancelRun = null;
    leaving = null;
    window.clearTimeout(winTimer);
    if (session) session.setBusy(false);
  }
  app.replaceChildren();
  if (screen === "advice") drawAdvice();
  else if (screen === "title") drawTitle();
  else if (screen === "select") drawSelect();
  else if (screen === "settings") drawSettings();
  else drawPlay();
  audio.sync(progress.load());
}

function drawAdvice(): void {
  const page = document.createElement("div");
  page.className = "advice";
  page.append(ageBadge(COPY.ageMark), heading(COPY.healthTitle));
  for (const line of HEALTH_LINES) {
    const row = document.createElement("p");
    row.textContent = line;
    page.append(row);
  }
  const note = document.createElement("div");
  note.className = "age-pill";
  note.textContent = COPY.ageSelf;
  page.append(note, action(ICON.enter, "primary", () => {
    screen = "title";
    render();
  }, COPY.enter));
  app.append(page);
}

function drawTitle(): void {
  const data = progress.load();
  const page = column();
  const badge = document.createElement("div");
  badge.className = "age-pill";
  badge.textContent = COPY.ageSelf;
  page.append(hero(), heading(COPY.title), badge);
  const stack = document.createElement("div");
  stack.className = "stack";
  stack.append(action(ICON.start, "primary", () => openSelect(), COPY.start));
  if (data.resume || data.unlockedLevel > 1 || data.clearCount > 0) {
    stack.append(action(ICON.continue, "primary blue", () => continueGame(), COPY.continue));
  }
  stack.append(action(ICON.settings, "", () => { screen = "settings"; render(); }, COPY.settings));
  page.append(stack);
  app.append(page);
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
  }, `${COPY.music} ${data.musicOn ? COPY.on : COPY.off}`));
  stack.append(action(data.sfxOn ? ICON.sfxOn : ICON.sfxOff, "", () => {
    const next = progress.load();
    next.sfxOn = !next.sfxOn;
    progress.save(next);
    render();
  }, `${COPY.sfx} ${data.sfxOn ? COPY.on : COPY.off}`));
  stack.append(action(ICON.back, "blue", () => { screen = "title"; render(); }, COPY.back));
  page.append(stack);
  app.append(page);
}

function drawSelect(): void {
  const page = document.createElement("div");
  page.className = "select-screen";
  const row = document.createElement("div");
  row.className = "select-head";
  const back = action(ICON.back, "back", () => { screen = "title"; render(); }, COPY.back);
  row.append(back, heading(COPY.title));
  const grid = document.createElement("div");
  grid.className = "grid";
  for (const item of pack.levels) {
    const unlocked = progress.isUnlocked(item.id);
    const button = document.createElement("button");
    button.type = "button";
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
  app.append(page);
}

function drawPlay(): void {
  if (!session || !level) {
    screen = "select";
    drawSelect();
    return;
  }
  const view = viewport();
  const layout = layoutPlay({
    screenW: view.w,
    screenH: view.h,
    cols: level.width,
    rows: level.height,
    bannerHeight: 0,
    safeBottom: safeBottom(),
  });
  const stage = document.createElement("div");
  stage.className = "stage";
  stage.style.width = `${view.w}px`;
  stage.style.height = `${view.h}px`;
  stage.style.top = `${view.top}px`;
  const meadow = document.createElement("div");
  meadow.className = "meadow-back";
  const meadowTop = Math.max(0, layout.pen.y + layout.pen.h - 6);
  meadow.style.top = `${meadowTop}px`;
  meadow.style.height = `${Math.max(0, view.h - meadowTop)}px`;
  stage.append(meadow);
  drawPaths(stage, layout, view.w, view.h);
  const butterfly = document.createElement("i");
  butterfly.className = "butterfly";
  butterfly.style.left = "12%";
  butterfly.style.top = `${Math.max(8, layout.board.y - 28)}px`;
  const butterflyTwo = document.createElement("i");
  butterflyTwo.className = "butterfly";
  butterflyTwo.style.right = "10%";
  butterflyTwo.style.top = `${layout.grass.y + 8}px`;
  butterflyTwo.style.animationDelay = "0.8s";
  stage.append(butterfly, butterflyTwo);
  const arrived = session.pen.filter((id) => id !== leaving?.id);
  const pen = region("pen", layout.pen);
  const penTitle = document.createElement("div");
  penTitle.className = "pen-title";
  penTitle.textContent = `${levelTitle(level.id)} · ${COPY.pen} ${arrived.length}`;
  const faces = document.createElement("div");
  faces.className = "pen-row";
  const home = arrived.slice(-6);
  home.forEach((id, index) => {
    const face = document.createElement("img");
    face.className = index === home.length - 1 ? "face newest" : "face";
    face.alt = "";
    face.src = textureUrl.sheep_happy_D ?? "";
    face.title = id;
    faces.append(face);
  });
  if (justHome) {
    justHome = false;
    for (const [dx, emoji] of [[-18, "♥"], [8, "★"], [22, "♥"]] as const) {
      const heart = document.createElement("span");
      heart.className = "heart";
      heart.textContent = emoji;
      heart.style.left = `calc(50% + ${dx}px)`;
      heart.style.bottom = "28px";
      pen.append(heart);
    }
  }
  pen.append(penTitle, faces);
  drawFence(pen, layout, !leaving && arrived.length === level.sheep.length && level.sheep.length > 0);
  stage.append(pen);

  const bar = region("toolbar", layout.toolbar);
  const audioState = progress.load();
  const muted = !audioState.musicOn && !audioState.sfxOn;
  const buttons: Array<{ icon: string; label: string; className: string; count?: number; run: () => void }> = [
    { icon: ICON.undo, label: COPY.undo, className: "", run: onUndo },
    { icon: ICON.reset, label: COPY.reset, className: "", run: onReset },
  ];
  if (showRotateButton(level.maxRotates, session.rotatesLeft)) {
    buttons.push({
      icon: ICON.rotate,
      label: rotateLabel(session.rotatesLeft),
      className: "primary",
      count: session.rotatesLeft,
      run: onRotate,
    });
  }
  buttons.push(
    { icon: ICON.back, label: COPY.back, className: "quiet", run: () => { screen = "select"; render(); } },
    { icon: muted ? ICON.soundOff : ICON.soundOn, label: muted ? COPY.sound : COPY.mute, className: "", run: onMute },
  );
  const gap = 8;
  const size = Math.max(36, Math.min(56, Math.floor((layout.toolbar.w - gap * (buttons.length - 1)) / buttons.length)));
  for (const item of buttons) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = item.className;
    button.textContent = item.icon;
    button.setAttribute("aria-label", item.label);
    button.style.flex = "0 0 auto";
    button.style.width = `${size}px`;
    button.style.height = `${size}px`;
    button.style.minWidth = `${size}px`;
    button.style.minHeight = `${size}px`;
    button.style.fontSize = `${Math.round(size * 0.52)}px`;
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
  stage.append(bar);

  const board = region("board", layout.board);
  const cell = layout.cell;
  for (let r = 0; r < level.height; r += 1) {
    for (let c = 0; c < level.width; c += 1) {
      const tile = document.createElement("div");
      tile.className = (r + c) % 2 === 0 ? "cell" : "cell alt";
      if ((r + c) % 5 === 0) tile.classList.add("bloom");
      if (textureUrl.grass_cell) {
        tile.style.backgroundImage = `url("${textureUrl.grass_cell}")`;
      }
      place(tile, {
        x: c * cell + 4,
        y: r * cell + 4,
        w: cell - 8,
        h: cell - 8,
      });
      board.append(tile);
    }
  }
  for (const obstacle of level.obstacles) {
    const node = document.createElement("div");
    const kind = obstacleKind(obstacle);
    node.className = `obstacle ${kind}`;
    const picture = document.createElement("img");
    picture.alt = "";
    picture.src = textureUrl[kind === "hay" ? "obstacle_hay" : "obstacle_rock"] ?? "";
    node.append(picture);
    place(node, cellBox(obstacle.c, obstacle.r, cell, 6));
    board.append(node);
  }
  for (const sheep of session.sheep) {
    board.append(sheepButton(sheep, cell, false));
  }
  if (leaving) {
    const ghost = session.level.sheep.find((sheep) => sheep.id === leaving?.id);
    const current = ghost
      ? { ...ghost, dir: leaving.dir }
      : { id: leaving.id, r: 0, c: 0, dir: leaving.dir };
    const node = sheepButton(current, cell, true);
    node.classList.add("leaving", "launch", "run-home");
    const local = sheepBox(current.c, current.r, cell);
    place(node, { x: layout.board.x + local.x, y: layout.board.y + local.y, w: local.w, h: local.h });
    stage.append(node);
    const foot = {
      x: layout.board.x + local.x + local.w / 2,
      y: layout.board.y + local.y + local.h,
    };
    for (let puffIndex = 0; puffIndex < 5; puffIndex += 1) {
      const puff = document.createElement("span");
      puff.className = `dust dir-${current.dir}`;
      puff.style.left = `${foot.x - 8 + (puffIndex % 2 === 0 ? -8 : 8)}px`;
      puff.style.top = `${foot.y - 10}px`;
      puff.style.animationDelay = `${puffIndex * 40}ms`;
      stage.append(puff);
    }
    runHome(node, current, layout, cell);
  }
  if (
    session.selectedId &&
    showRotateButton(level.maxRotates, session.rotatesLeft)
  ) {
    const selected = session.sheep.find((sheep) => sheep.id === session?.selectedId);
    if (selected) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "chip";
      chip.textContent = ICON.rotate;
      chip.setAttribute("aria-label", rotateLabel(session.rotatesLeft));
      const box = sheepBox(selected.c, selected.r, cell);
      chip.style.left = `${layout.board.x + box.x + box.w - 18}px`;
      chip.style.top = `${layout.board.y + box.y - 10}px`;
      chip.addEventListener("click", (event) => {
        event.stopPropagation();
        audio.tap();
        onRotate();
      });
      stage.append(chip);
    }
  }
  stage.append(board);

  const grass = region("grass", layout.grass);
  grass.setAttribute("aria-hidden", "true");
  decorateMeadow(grass);
  stage.append(grass);
  if (celebrated) stage.append(drawConfetti());

  if (level.tutorial && !sawLeave) {
    const hint = document.createElement("div");
    hint.className = "hint";
    hint.textContent = COPY.level1Hint;
    const below = layout.board.y + layout.board.h;
    const room = Math.max(0, layout.grass.y - below);
    hint.style.top = `${below + Math.max(4, (room - 32) / 2)}px`;
    stage.append(hint);
    const target = session.sheep.find((sheep) => session?.canLeave(sheep.id));
    if (target) {
      const finger = document.createElement("img");
      finger.className = "finger";
      finger.alt = "";
      finger.src = textureUrl.finger ?? "";
      const box = sheepBox(target.c, target.r, cell);
      const size = Math.min(68, cell * 0.7);
      finger.style.width = `${size}px`;
      finger.style.height = `${size}px`;
      // The fingertip sits at the lower-right of the picture, on the sheep.
      finger.style.left = `${layout.board.x + box.x + box.w * 0.55 - size * 0.78}px`;
      finger.style.top = `${layout.board.y + box.y + box.h * 0.48 - size * 0.82}px`;
      stage.append(finger);
    }
  }
  if (level.rotateTutorial && !sawRotate) {
    const hint = document.createElement("div");
    hint.className = "hint";
    hint.textContent = COPY.rotateTutorial;
    hint.style.top = `${Math.max(layout.toolbar.y + layout.toolbar.h, layout.board.y - 28)}px`;
    stage.append(hint);
  } else if (session.suggestRotate() && !modal) {
    const hint = document.createElement("div");
    hint.className = "hint";
    hint.textContent = COPY.tryRotate;
    hint.style.top = `${Math.max(layout.toolbar.y + layout.toolbar.h, layout.board.y - 28)}px`;
    stage.append(hint);
  }

  if (modal === "win" || (modal === null && session.isStuck() && !leaving)) modal = session.isWin() ? "win" : "stuck";
  if (modal) stage.append(drawModal(modal));
  app.append(stage);
}

function sheepButton(sheep: Sheep, cell: number, ghost: boolean): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `sheep dir-${sheep.dir}`;
  if (!ghost && session?.selectedId === sheep.id) button.classList.add("selected");
  if (!ghost && shaking === sheep.id) button.classList.add("shake");
  if (!ghost && turnedId === sheep.id) button.classList.add("turned");
  const state = ghost ? "run" : shaking === sheep.id ? "blocked" : "idle";
  const picture = document.createElement("img");
  picture.alt = "";
  picture.src = textureUrl[`sheep_${state}_${sheep.dir}`] ?? textureUrl[`sheep_idle_${sheep.dir}`] ?? "";
  picture.style.animationDelay = `${((sheep.r * 5 + sheep.c * 3) % 8) * 0.18}s`;
  button.append(picture);
  if (!ghost && shaking === sheep.id) {
    const bubble = document.createElement("span");
    bubble.className = "bubble";
    bubble.textContent = "嗯？";
    button.append(bubble);
  }
  if (!ghost && turnedId === sheep.id) {
    const ring = document.createElement("span");
    ring.className = "ring";
    button.append(ring);
  }
  button.setAttribute("aria-label", `${sheep.id} ${facing(sheep.dir)}`);
  place(button, sheepBox(sheep.c, sheep.r, cell));
  if (!ghost) {
    button.addEventListener("click", () => onTap(sheep.id));
  }
  return button;
}

function drawModal(kind: "win" | "stuck"): HTMLElement {
  const overlay = document.createElement("div");
  overlay.className = "modal";
  const sheet = document.createElement("div");
  sheet.className = "sheet";
  const title = document.createElement("h2");
  title.textContent = kind === "win" ? COPY.win : COPY.stuck;
  sheet.append(title);
  if (kind === "win") {
    const hasNext = level !== null && level.id < pack.levels.length;
    sheet.append(action(hasNext ? ICON.next : ICON.home, "primary", () => {
      modal = null;
      if (!level || !hasNext) {
        screen = "select";
        render();
        return;
      }
      playLevel(level.id + 1);
    }, hasNext ? COPY.next : COPY.backToSelect));
    sheet.append(action(ICON.replay, "", () => { modal = null; onReset(); }, COPY.replay));
  } else {
    sheet.append(action(ICON.undo, "primary", () => onUndo(), COPY.undo));
    sheet.append(action(ICON.reset, "", () => { modal = null; onReset(); }, COPY.reset));
  }
  overlay.append(sheet);
  overlay.addEventListener("click", (event) => event.stopPropagation());
  return overlay;
}

function onTap(id: string): void {
  if (!session || session.busy) return;
  const result = session.tap(id);
  if (result.kind === "ignored") return;
  if (result.kind === "blocked") {
    audio.baa(true);
    shaking = id;
    render();
    window.setTimeout(() => {
      if (shaking === id) {
        shaking = null;
        render();
      }
    }, 720);
    return;
  }
  sawLeave = true;
  shaking = null;
  audio.baa(false);
  audio.trot();
  session.setBusy(true);
  leaving = { id, dir: result.sheep.dir };
  persist();
  render();
}

function onRotate(): void {
  if (!session || session.busy) return;
  const result = session.rotate();
  if (!result.ok) return;
  sawRotate = true;
  turnedId = session.selectedId;
  audio.whoosh();
  persist();
  render();
  const spun = turnedId;
  window.setTimeout(() => {
    if (turnedId === spun) turnedId = null;
  }, 320);
}

function onUndo(): void {
  if (!session || session.busy || !session.undo()) return;
  modal = null;
  persist();
  render();
}

function onReset(): void {
  if (!session || session.busy) return;
  cancelRun?.();
  cancelRun = null;
  window.clearTimeout(winTimer);
  session.reset();
  sawLeave = false;
  sawRotate = false;
  leaving = null;
  modal = null;
  celebrated = false;
  persist();
  render();
}

function onMute(): void {
  const data = progress.load();
  const hearing = data.musicOn || data.sfxOn;
  data.musicOn = !hearing;
  data.sfxOn = !hearing;
  progress.save(data);
  render();
}

function playLevel(id: number, resume?: ResumeState): void {
  const next = pack.levels.find((item) => item.id === id);
  if (!next || !progress.isUnlocked(id)) {
    screen = "select";
    render();
    return;
  }
  cancelRun?.();
  cancelRun = null;
  window.clearTimeout(winTimer);
  level = next;
  session = new Session(next);
  sawLeave = false;
  sawRotate = false;
  leaving = null;
  modal = null;
  shaking = null;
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
  return safeInset("bottom");
}

function viewport(): { w: number; h: number; top: number } {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const top = safeInset("top");
  const left = safeInset("left");
  const right = safeInset("right");
  return {
    w: Math.max(1, width - left - right),
    h: Math.max(1, height - top),
    top,
  };
}

/** Stop pinch-zoom, double-tap zoom, and page dragging without eating a single tap. */
function lockViewport(): void {
  const stop = (event: Event) => {
    event.preventDefault();
  };
  for (const name of ["gesturestart", "gesturechange", "gestureend"]) {
    document.addEventListener(name, stop, { passive: false });
  }
  document.addEventListener(
    "touchmove",
    (event) => {
      if (event.cancelable) event.preventDefault();
    },
    { passive: false },
  );
  let lastTap = 0;
  document.addEventListener(
    "touchend",
    (event) => {
      const now = performance.now();
      if (now - lastTap < 280 && event.cancelable) event.preventDefault();
      lastTap = now;
    },
    { passive: false },
  );
  document.addEventListener(
    "wheel",
    (event) => {
      if (event.ctrlKey) event.preventDefault();
    },
    { passive: false },
  );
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

function drawPaths(stage: HTMLElement, layout: PlayLayout, width: number, height: number): void {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "road");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  const edge = svgPath(roadOutline(layout.paths));
  edge.setAttribute("fill", "none");
  edge.setAttribute("stroke", "#8ed07a");
  edge.setAttribute("stroke-width", "12");
  edge.setAttribute("stroke-linejoin", "round");
  edge.setAttribute("stroke-linecap", "round");
  svg.append(edge);
  const bands = [layout.paths.left, layout.paths.right, layout.paths.top, layout.paths.bottom];
  for (const band of bands) {
    svg.append(svgRect(band, "#f3d7ae"));
    const mx = Math.min(band.w * 0.22, 10);
    const my = Math.min(band.h * 0.22, 8);
    if (band.w - mx * 2 >= 6 && band.h - my * 2 >= 6) {
      svg.append(svgRect({ x: band.x + mx, y: band.y + my, w: band.w - mx * 2, h: band.h - my * 2 }, "#f8e6c4"));
    }
  }
  const decor = roadDecor(layout.paths);
  for (const pebble of decor.pebbles) {
    const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    dot.setAttribute("cx", pebble.x.toFixed(1));
    dot.setAttribute("cy", pebble.y.toFixed(1));
    dot.setAttribute("r", pebble.r.toFixed(2));
    dot.setAttribute("fill", pebble.light ? "#e7c89a" : "#c49a62");
    svg.append(dot);
  }
  for (const post of decor.posts) {
    const wood = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    wood.setAttribute("cx", post.x.toFixed(1));
    wood.setAttribute("cy", post.y.toFixed(1));
    wood.setAttribute("r", "3.4");
    wood.setAttribute("fill", "#c4894a");
    svg.append(wood);
    const cap = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    cap.setAttribute("cx", (post.x - 0.8).toFixed(1));
    cap.setAttribute("cy", (post.y - 0.8).toFixed(1));
    cap.setAttribute("r", "1.2");
    cap.setAttribute("fill", "#e2b27a");
    svg.append(cap);
  }
  stage.append(svg);
}

function svgPath(points: Point[]): SVGPathElement {
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  const d = points.map((point, index) => `${index === 0 ? "M" : "L"}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(" ");
  path.setAttribute("d", `${d} Z`);
  return path;
}

function svgRect(rect: Rect, fill: string): SVGRectElement {
  const node = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  node.setAttribute("x", rect.x.toFixed(1));
  node.setAttribute("y", rect.y.toFixed(1));
  node.setAttribute("width", Math.max(0, rect.w).toFixed(1));
  node.setAttribute("height", Math.max(0, rect.h).toFixed(1));
  node.setAttribute("fill", fill);
  return node;
}

function decorateMeadow(grass: HTMLElement): void {
  const spots: Array<[string, string, string]> = [
    ["tuft", "8%", "34%"],
    ["flower white", "20%", "48%"],
    ["clover", "36%", "30%"],
    ["flower pink", "52%", "52%"],
    ["mushroom", "68%", "36%"],
    ["flower yellow", "84%", "46%"],
    ["tuft", "46%", "68%"],
    ["clover", "90%", "62%"],
  ];
  spots.forEach(([className, left, top], index) => {
    const node = document.createElement("i");
    node.className = className;
    node.style.left = left;
    node.style.top = top;
    node.style.animationDelay = `${index * 0.15}s`;
    grass.append(node);
  });
}

function drawConfetti(): HTMLElement {
  const layer = document.createElement("div");
  layer.className = "confetti-layer";
  layer.setAttribute("aria-hidden", "true");
  const colors = ["#ff8fab", "#ffe27a", "#8ed0ff", "#b8f0a0", "#fff", "#ffb703"];
  for (let index = 0; index < 28; index += 1) {
    const bit = document.createElement("i");
    bit.className = "confetti";
    bit.style.left = `${4 + ((index * 37) % 92)}%`;
    bit.style.background = colors[index % colors.length] ?? "#fff";
    bit.style.animationDelay = `${(index % 7) * 0.05}s`;
    bit.style.transform = `rotate(${index * 18}deg)`;
    layer.append(bit);
  }
  return layer;
}

function drawFence(pen: HTMLElement, layout: PlayLayout, closed: boolean): void {
  const row = document.createElement("div");
  row.className = "fence-row";
  const railH = Math.max(52, Math.round(layout.pen.h * 0.4));
  row.style.height = `${railH}px`;
  pen.style.paddingBottom = `${Math.max(36, railH - 14)}px`;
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
      row.append(mouth);
    }
  }
  for (let x = -panelW * 0.35; x < layout.pen.w - panelW * 0.2; x += step) {
    const center = x + panelW / 2;
    const hole = holeAt(center);
    if (hole && !closed) continue;
    const img = document.createElement("img");
    img.className = hole ? "fence-panel shut" : "fence-panel";
    img.alt = "";
    img.src = textureUrl.pen ?? "";
    img.style.left = `${center - draw / 2}px`;
    img.style.width = `${draw}px`;
    img.style.height = `${draw}px`;
    img.style.bottom = `${-(1 - foot) * draw}px`;
    row.append(img);
  }
  pen.append(row);
}

function runHome(node: HTMLButtonElement, sheep: Sheep, layout: PlayLayout, cell: number): void {
  const points = homeWaypoints({
    dir: sheep.dir,
    col: sheep.c,
    row: sheep.r,
    cell,
    board: layout.board,
    paths: layout.paths,
    pen: layout.pen,
  });
  const box = sheepBox(sheep.c, sheep.r, cell);
  let seg = 0;
  let segStart = performance.now();
  let frame = 0;
  const speed = 240;

  const applyDir = (dir: Dir) => {
    node.className = `sheep dir-${dir} leaving run-home`;
    const picture = node.querySelector("img");
    if (picture instanceof HTMLImageElement) {
      picture.src = textureUrl[`sheep_run_${dir}`] ?? picture.src;
    }
  };

  const placeCenter = (x: number, y: number) => {
    node.style.left = `${x - box.w / 2}px`;
    node.style.top = `${y - box.h / 2}px`;
    node.style.width = `${box.w}px`;
    node.style.height = `${box.h}px`;
  };

  applyDir(points.length > 1 ? segmentDir(points[0]!, points[1]!) : sheep.dir);
  const first = points[0];
  if (first) placeCenter(first.x, first.y);

  const finish = () => {
    if (!leaving || leaving.id !== sheep.id) return;
    cancelRun?.();
    cancelRun = null;
    leaving = null;
    const won = Boolean(session?.isWin());
    justHome = true;
    audio.enter();
    if (won && level && !celebrated) {
      celebrated = true;
      progress.onWin(level.id, pack.levels.length);
      audio.success();
      if (session) session.setBusy(true);
      persist();
      render();
      winTimer = window.setTimeout(() => {
        if (!session?.isWin() || screen !== "play") return;
        session.setBusy(false);
        modal = "win";
        render();
      }, 680);
      return;
    }
    if (session) session.setBusy(false);
    persist();
    render();
  };

  const tick = (now: number) => {
    if (!leaving || leaving.id !== sheep.id || screen !== "play" || !node.isConnected) {
      if (session && leaving?.id === sheep.id) session.setBusy(false);
      leaving = null;
      cancelRun = null;
      return;
    }
    if (seg >= points.length - 1) {
      finish();
      return;
    }
    const from = points[seg]!;
    const to = points[seg + 1]!;
    const dist = Math.hypot(to.x - from.x, to.y - from.y);
    const dur = Math.max(170, (dist / speed) * 1000);
    const t = Math.min(1, (now - segStart) / dur);
    placeCenter(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t);
    if (Math.floor(now / 70) !== Math.floor((now - 16) / 70)) {
      const puff = document.createElement("span");
      puff.className = now % 140 < 70 ? "dust" : "spark";
      puff.style.left = `${from.x + (to.x - from.x) * t - 6}px`;
      puff.style.top = `${from.y + (to.y - from.y) * t - 8}px`;
      node.parentElement?.append(puff);
      window.setTimeout(() => puff.remove(), 480);
    }
    if (t < 1) {
      frame = requestAnimationFrame(tick);
      return;
    }
    seg += 1;
    segStart = now;
    if (seg >= points.length - 1) {
      finish();
      return;
    }
    applyDir(segmentDir(points[seg]!, points[seg + 1]!));
    frame = requestAnimationFrame(tick);
  };

  cancelRun = () => cancelAnimationFrame(frame);
  frame = requestAnimationFrame(tick);
}

function region(className: string, rect: Rect): HTMLElement {
  const node = document.createElement("div");
  node.className = `panel ${className}`;
  place(node, rect);
  return node;
}

function place(node: HTMLElement, rect: Rect): void {
  node.style.left = `${rect.x}px`;
  node.style.top = `${rect.y}px`;
  node.style.width = `${rect.w}px`;
  node.style.height = `${rect.h}px`;
}

function column(): HTMLElement {
  const page = document.createElement("div");
  page.className = "title-screen";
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

function ageBadge(text: string): HTMLElement {
  const node = document.createElement("div");
  node.className = "age-badge";
  node.textContent = text;
  return node;
}

function action(icon: string, className: string, run: () => void, label = icon): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.textContent = icon;
  button.setAttribute("aria-label", label);
  button.addEventListener("click", () => {
    audio.unlock();
    if (!className.includes("skip-tap")) audio.tap();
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

class PastureAudio {
  private readonly bgm = new Audio(bgmUrl);
  private unlocked = false;

  constructor() {
    this.bgm.loop = true;
    this.bgm.volume = 0.24;
  }

  unlock(): void {
    this.unlocked = true;
    this.sync(progress.load());
  }

  sync(data: { musicOn: boolean }): void {
    this.bgm.volume = data.musicOn ? 0.24 : 0;
    if (!this.unlocked || !data.musicOn) {
      this.bgm.pause();
      return;
    }
    void this.bgm.play().catch(() => undefined);
  }

  tap(): void {
    this.play(tapUrl, 0.38);
  }

  baa(soft: boolean): void {
    const rate = 0.94 + Math.random() * 0.12;
    this.play(soft ? baaSoftUrl : baaUrl, soft ? 0.28 : 0.46, rate);
  }

  whoosh(): void {
    this.play(whooshUrl, 0.32);
  }

  trot(): void {
    this.play(trotUrl, 0.36);
  }

  enter(): void {
    this.play(enterUrl, 0.42, 0.98 + Math.random() * 0.06);
  }

  success(): void {
    this.play(successUrl, 0.5);
  }

  private play(url: string, volume: number, rate = 1): void {
    if (!progress.load().sfxOn) return;
    const clip = new Audio(url);
    clip.volume = volume;
    clip.playbackRate = rate;
    void clip.play().catch(() => undefined);
  }
}

audio = new PastureAudio();
render();
