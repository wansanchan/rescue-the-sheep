import levels from "../../assets/resources/levels/levels.json";
import baaUrl from "../../assets/resources/audio/baa.wav";
import baaSoftUrl from "../../assets/resources/audio/baa-soft.wav";
import bgmUrl from "../../assets/resources/audio/bgm.wav";
import successUrl from "../../assets/resources/audio/success.wav";
import tapUrl from "../../assets/resources/audio/tap.wav";
import trotUrl from "../../assets/resources/audio/trot.wav";
import whooshUrl from "../../assets/resources/audio/whoosh.wav";
import { COPY, HEALTH_LINES, levelTitle, rotateLabel } from "../../assets/scripts/core/copy";
import { obstacleKind, parseLevelPack } from "../../assets/scripts/core/level";
import { layoutPlay, type Rect } from "../../assets/scripts/core/layout";
import { Progress, type KeyValueStore, type ResumeState } from "../../assets/scripts/core/progress";
import { showRotateButton } from "../../assets/scripts/core/rules";
import { Session } from "../../assets/scripts/core/session";
import { DELTA, type Dir, type LevelDef, type Sheep } from "../../assets/scripts/core/types";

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
let modal: "win" | "stuck" | null = null;

document.addEventListener("pointerdown", () => audio.unlock(), { once: true });
window.addEventListener("resize", () => {
  if (!leaving) render();
});

function render(): void {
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
  page.append(note, action(COPY.enter, "primary", () => {
    screen = "title";
    render();
  }));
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
  stack.append(action(COPY.start, "primary", () => openSelect()));
  if (data.resume || data.unlockedLevel > 1 || data.clearCount > 0) {
    stack.append(action(COPY.continue, "primary blue", () => continueGame()));
  }
  stack.append(action(COPY.settings, "", () => { screen = "settings"; render(); }));
  page.append(stack);
  app.append(page);
}

function drawSettings(): void {
  const data = progress.load();
  const page = column();
  page.append(heading(COPY.settings));
  const stack = document.createElement("div");
  stack.className = "stack";
  stack.append(action(`${COPY.music} ${data.musicOn ? COPY.on : COPY.off}`, "", () => {
    const next = progress.load();
    next.musicOn = !next.musicOn;
    progress.save(next);
    render();
  }));
    stack.append(action(`${COPY.sfx} ${data.sfxOn ? COPY.on : COPY.off}`, "", () => {
    const next = progress.load();
    next.sfxOn = !next.sfxOn;
    progress.save(next);
    render();
  }));
  stack.append(action(COPY.back, "blue", () => { screen = "title"; render(); }));
  page.append(stack);
  app.append(page);
}

function drawSelect(): void {
  const page = document.createElement("div");
  page.className = "select-screen";
  const row = document.createElement("div");
  row.className = "select-head";
  const back = action(COPY.back, "back", () => { screen = "title"; render(); });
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
  const pen = region("pen", layout.pen);
  const penTitle = document.createElement("div");
  penTitle.className = "pen-title";
  penTitle.textContent = `${levelTitle(level.id)} · ${COPY.pen} ${session.pen.length}`;
  const faces = document.createElement("div");
  faces.className = "pen-row";
  for (const id of session.pen.slice(-8)) {
    const face = document.createElement("img");
    face.className = "face";
    face.alt = "";
    face.src = textureUrl.sheep_happy_D ?? "";
    face.title = id;
    faces.append(face);
  }
  pen.append(penTitle, faces);
  stage.append(pen);

  const bar = region("toolbar", layout.toolbar);
  const audioState = progress.load();
  const muted = !audioState.musicOn && !audioState.sfxOn;
  const buttons: Array<{ label: string; className: string; run: () => void }> = [
    { label: COPY.undo, className: "", run: onUndo },
    { label: COPY.reset, className: "", run: onReset },
  ];
  if (showRotateButton(level.maxRotates, session.rotatesLeft)) {
    buttons.push({ label: rotateLabel(session.rotatesLeft), className: "primary", run: onRotate });
  }
  buttons.push(
    { label: COPY.back, className: "quiet", run: () => { screen = "select"; render(); } },
    { label: muted ? COPY.sound : COPY.mute, className: "", run: onMute },
  );
  for (const item of buttons) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = item.className;
    button.textContent = item.label;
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
      place(tile, {
        x: c * cell + 3,
        y: r * cell + 3,
        w: cell - 6,
        h: cell - 6,
      });
      board.append(tile);
    }
  }
  for (const obstacle of level.obstacles) {
    const node = document.createElement("div");
    node.className = obstacleKind(obstacle) === "hay" ? "hay" : "rock";
    place(node, cellBox(obstacle.c, obstacle.r, cell, 10));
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
    node.classList.add("leaving");
    board.append(node);
    const box = cellBox(current.c, current.r, cell, 8);
    for (let puffIndex = 0; puffIndex < 6; puffIndex += 1) {
      const puff = document.createElement("span");
      puff.className = `dust dir-${current.dir}`;
      puff.style.left = `${box.x + box.w / 2 - 8 + (puffIndex % 2 === 0 ? -6 : 8)}px`;
      puff.style.top = `${box.y + box.h / 2 + (puffIndex % 3) * 4}px`;
      puff.style.animationDelay = `${puffIndex * 40}ms`;
      board.append(puff);
    }
    requestAnimationFrame(() => node.classList.add("go"));
    const finish = () => {
      if (!leaving || leaving.id !== current.id) return;
      leaving = null;
      if (session) session.setBusy(false);
      if (session?.isWin()) {
        modal = "win";
        progress.onWin(level!.id, pack.levels.length);
        audio.success();
      }
      persist();
      render();
    };
    node.addEventListener("transitionend", finish, { once: true });
    window.setTimeout(finish, 420);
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
      chip.textContent = "转";
      chip.setAttribute("aria-label", rotateLabel(session.rotatesLeft));
      const box = cellBox(selected.c, selected.r, cell, 8);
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
  stage.append(grass);

  if (level.tutorial && !sawLeave) {
    const hint = document.createElement("div");
    hint.className = "hint";
    hint.textContent = COPY.level1Hint;
    hint.style.top = `${Math.min(layout.board.y + layout.board.h + 8, layout.grass.y - 28)}px`;
    stage.append(hint);
    const target = session.sheep.find((sheep) => session?.canLeave(sheep.id));
    if (target) {
      const finger = document.createElement("div");
      finger.className = "finger";
      const box = cellBox(target.c, target.r, cell, 8);
      finger.style.left = `${layout.board.x + box.x + box.w - 8}px`;
      finger.style.top = `${layout.board.y + box.y + box.h - 10}px`;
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
  const state = ghost ? "run" : shaking === sheep.id ? "blocked" : "idle";
  const picture = document.createElement("img");
  picture.alt = "";
  picture.src = textureUrl[`sheep_${state}_${sheep.dir}`] ?? textureUrl[`sheep_idle_${sheep.dir}`] ?? "";
  button.append(picture);
  button.setAttribute("aria-label", `${sheep.id} ${arrowFor(sheep.dir)}`);
  const box = cellBox(sheep.c, sheep.r, cell, 8);
  place(button, box);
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
    sheet.append(action(hasNext ? COPY.next : COPY.backToSelect, "primary", () => {
      modal = null;
      if (!level || !hasNext) {
        screen = "select";
        render();
        return;
      }
      playLevel(level.id + 1);
    }));
    sheet.append(action(COPY.replay, "", () => { modal = null; onReset(); }));
  } else {
    sheet.append(action(COPY.undo, "primary", () => onUndo()));
    sheet.append(action(COPY.reset, "", () => { modal = null; onReset(); }));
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
    }, 240);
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
  audio.whoosh();
  persist();
  render();
}

function onUndo(): void {
  if (!session || session.busy || !session.undo()) return;
  modal = null;
  persist();
  render();
}

function onReset(): void {
  if (!session || session.busy) return;
  session.reset();
  sawLeave = false;
  sawRotate = false;
  leaving = null;
  modal = null;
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
  level = next;
  session = new Session(next);
  sawLeave = false;
  sawRotate = false;
  leaving = null;
  modal = null;
  shaking = null;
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

function viewport(): { w: number; h: number } {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const column = Math.min(width, Math.round(height * (720 / 1280)));
  return { w: Math.max(280, column), h: height };
}

function safeBottom(): number {
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;visibility:hidden;padding-bottom:env(safe-area-inset-bottom)";
  document.body.append(probe);
  const value = Number.parseFloat(getComputedStyle(probe).paddingBottom) || 0;
  probe.remove();
  return value;
}

function cellBox(c: number, r: number, cell: number, inset: number): Rect {
  return { x: c * cell + inset / 2, y: r * cell + inset / 2, w: cell - inset, h: cell - inset };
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

function action(label: string, className: string, run: () => void): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.textContent = label;
  button.addEventListener("click", () => {
    audio.unlock();
    if (!className.includes("skip-tap")) audio.tap();
    run();
  });
  return button;
}

function arrowFor(dir: Dir): string {
  return DELTA[dir] ? { U: "↑", D: "↓", L: "←", R: "→" }[dir] : "·";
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
    this.bgm.volume = 0.35;
  }

  unlock(): void {
    this.unlocked = true;
    this.sync(progress.load());
  }

  sync(data: { musicOn: boolean }): void {
    this.bgm.volume = data.musicOn ? 0.35 : 0;
    if (!this.unlocked || !data.musicOn) {
      this.bgm.pause();
      return;
    }
    void this.bgm.play().catch(() => undefined);
  }

  tap(): void {
    this.play(tapUrl, 0.45);
  }

  baa(soft: boolean): void {
    this.play(soft ? baaSoftUrl : baaUrl, soft ? 0.35 : 0.6);
  }

  whoosh(): void {
    this.play(whooshUrl, 0.45);
  }

  trot(): void {
    this.play(trotUrl, 0.7);
  }

  success(): void {
    this.play(successUrl, 0.7);
  }

  private play(url: string, volume: number): void {
    if (!progress.load().sfxOn) return;
    const clip = new Audio(url);
    clip.volume = volume;
    void clip.play().catch(() => undefined);
  }
}

audio = new PastureAudio();
render();
