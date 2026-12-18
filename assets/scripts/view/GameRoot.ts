import {
  _decorator,
  AudioClip,
  AudioSource,
  Color,
  Component,
  JsonAsset,
  Node,
  ResolutionPolicy,
  Sprite,
  SpriteFrame,
  Label,
  UIOpacity,
  UITransform,
  Vec3,
  resources,
  tween,
  view,
} from "cc";
import { TrafficMainAds, parseAdConfig, type AdUnitConfig, type GrassNotice, type ScreenMetrics } from "../core/ads";
import { COPY, HEALTH_LINES, ICON, levelTitle } from "../core/copy";
import { toneForIcon } from "../core/icons";
import { DELTA } from "../core/types";
import { obstacleKind, parseLevelPack } from "../core/level";
import { DESIGN_H, DESIGN_W, homeWaypoints, layoutPlay, rectCenter, segmentDir, type PlayLayout } from "../core/layout";
import { Progress, type ResumeState } from "../core/progress";
import { textureKey } from "../core/pose";
import { showRotateButton } from "../core/rules";
import { RunSet } from "../core/runs";
import { Session } from "../core/session";
import type { LevelDef, LevelPack, Sheep } from "../core/types";
import { cocosStore, wechatAdFactory, wechatSafeBottomPx, wechatScreen } from "../platform/wechat";
import { PALETTE, addLabel, addSprite, bindKidPress, clear, onTap, paintKidIcon, paintKidShell, paintRoad, paintRound, place, shake, uiNode } from "./ui";

const { ccclass } = _decorator;

type Screen = "title" | "select" | "play";

@ccclass("GameRoot")
export class GameRoot extends Component {
  private pack: LevelPack = { levels: [] };
  private adConfig: AdUnitConfig = parseAdConfig(null);
  private frames = new Map<string, SpriteFrame>();
  private clips = new Map<string, AudioClip>();
  private progress = new Progress(cocosStore());
  private screenMetrics: ScreenMetrics = { screenWidth: 375, screenHeight: 667 };
  private ads: TrafficMainAds | null = null;
  private bannerDesign = 0;
  private root!: Node;
  private session: Session | null = null;
  private level: LevelDef | null = null;
  private screen: Screen = "title";
  private sheepNodes = new Map<string, Node>();
  private settingsOpen = false;
  private sawLeave = false;
  private sawRotate = false;
  private turnedId: string | null = null;
  private bgm: AudioSource | null = null;
  private sfx: AudioSource | null = null;
  private readonly runs = new RunSet();
  private epoch = 0;
  private readonly stops: Array<() => void> = [];
  private celebrated = false;
  private dustCount = 0;
  private penLabel: Label | null = null;

  onLoad(): void {
    view.setDesignResolutionSize(DESIGN_W, DESIGN_H, ResolutionPolicy.FIXED_WIDTH);
    this.root = uiNode("root", this.node, DESIGN_W, DESIGN_H);
    this.bgm = this.node.addComponent(AudioSource);
    this.sfx = this.node.addComponent(AudioSource);
    this.bgm.loop = true;
    this.bgm.volume = 0.24;
    view.setResizeCallback(() => {
      if (this.screen === "play") this.renderPlay();
    });
    void this.boot();
  }

  onDestroy(): void {
    this.ads?.destroyBanner();
    view.setResizeCallback(null);
  }

  private async boot(): Promise<void> {
    await Promise.all([this.loadJson(), this.loadFrames(), this.loadClips()]);
    this.screenMetrics = wechatScreen();
    this.ads = new TrafficMainAds({
      config: this.adConfig,
      factory: wechatAdFactory(),
      screen: this.screenMetrics,
      safeBottomPx: wechatSafeBottomPx(),
      onGrass: (notice) => this.onGrass(notice),
    });
    this.applyAudio();
    this.showTitle();
  }

  private loadJson(): Promise<void> {
    return new Promise((resolve) => {
      resources.load("levels/levels", JsonAsset, (levelError, levelAsset) => {
        if (!levelError && levelAsset) {
          try {
            this.pack = parseLevelPack(levelAsset.json);
          } catch (error) {
            console.error(error);
          }
        }
        resources.load("config/ads", JsonAsset, (adError, adAsset) => {
          if (!adError && adAsset) {
            try {
              this.adConfig = parseAdConfig(adAsset.json);
            } catch (error) {
              console.error(error);
              this.adConfig = parseAdConfig(null);
            }
          }
          resolve();
        });
      });
    });
  }

  private loadFrames(): Promise<void> {
    return new Promise((resolve) => {
      resources.loadDir("textures", SpriteFrame, (error, frames) => {
        if (!error && frames) {
          for (const frame of frames) this.frames.set(frame.name, frame);
        }
        resolve();
      });
    });
  }

  private loadClips(): Promise<void> {
    return new Promise((resolve) => {
      resources.loadDir("audio", AudioClip, (error, clips) => {
        if (!error && clips) {
          for (const clip of clips) this.clips.set(clip.name, clip);
        }
        resolve();
      });
    });
  }

  private visible(): { w: number; h: number } {
    const size = view.getVisibleSize();
    return {
      w: size.width > 0 ? size.width : DESIGN_W,
      h: size.height > 0 ? size.height : DESIGN_H,
    };
  }

  private fitRoot(): { w: number; h: number } {
    const size = this.visible();
    const transform = this.root.getComponent(UITransform)!;
    transform.setContentSize(size.w, size.h);
    return size;
  }

  private showTitle(): void {
    this.leavePlay();
    this.screen = "title";
    this.settingsOpen = false;
    const { w, h } = this.fitRoot();
    clear(this.root);
    const bg = uiNode("sky", this.root, w, h);
    paintRound(bg, PALETTE.sky, 0);
    const footerH = Math.min(188, Math.max(150, Math.round(h * 0.18)));
    this.drawHealthFooter(w, h, footerH);
    const data = this.progress.load();
    const actions: Array<{ icon: string; hero?: boolean; run: () => void }> = [
      { icon: ICON.start, hero: true, run: () => this.showSelect() },
    ];
    if (data.resume || data.unlockedLevel > 1 || data.clearCount > 0) {
      actions.push({ icon: ICON.continue, run: () => this.continueGame() });
    }
    actions.push({ icon: ICON.settings, run: () => this.toggleSettings() });
    const top = h / 2 - 12;
    const bottom = -h / 2 + footerH + 16;
    const room = Math.max(1, top - bottom);
    const gap = 12;
    const btnH = Math.min(72, Math.max(56, Math.floor(room * 0.09)));
    const titleH = Math.min(68, Math.max(48, Math.floor(room * 0.08)));
    const chrome = titleH + actions.length * btnH + gap * (actions.length + 1);
    const heroSize = Math.max(64, Math.min(200, Math.floor(room * 0.3), Math.max(64, room - chrome - 4)));
    const block = heroSize + chrome;
    let cursor = bottom + (room + Math.min(block, room)) / 2;
    const hero = this.frames.get("sheep_happy_D") ?? this.frames.get("sheep_idle_D");
    if (hero) {
      const picture = addSprite(this.root, hero, heroSize, heroSize);
      place(picture, 0, cursor - heroSize / 2);
    }
    cursor -= heroSize + gap;
    const title = addLabel(this.root, COPY.title, Math.min(56, titleH - 8), PALETTE.ink, w - 80, titleH);
    place(title.node, 0, cursor - titleH / 2);
    cursor -= titleH + gap;
    const btnW = Math.min(300, w - 80);
    for (const action of actions) {
      this.button(this.root, action.icon, 0, cursor - btnH / 2, btnW, btnH, action.run, { hero: action.hero });
      cursor -= btnH + gap;
    }
    this.applyAudio();
  }

  /** Age line plus the four-line notice, centered under the title buttons. */
  private drawHealthFooter(screenW: number, screenH: number, footerH: number): void {
    const plateW = Math.min(screenW - 36, 640);
    const plate = uiNode("health", this.root, plateW, footerH);
    place(plate, 0, -screenH / 2 + footerH / 2 + 8);
    paintRound(plate, new Color(255, 248, 230, 206), 22);
    const lines = [COPY.ageLine, COPY.healthTitle, ...HEALTH_LINES];
    const lineH = (footerH - 18) / lines.length;
    const sizes = [18, 15, 14, 14, 14, 14];
    lines.forEach((line, index) => {
      const label = addLabel(plate, line, sizes[index] ?? 14, PALETTE.ink, plateW - 24, lineH);
      place(label.node, 0, footerH / 2 - 10 - lineH / 2 - index * lineH);
    });
  }

  private toggleSettings(): void {
    this.settingsOpen = !this.settingsOpen;
    if (!this.settingsOpen) {
      this.showTitle();
      return;
    }
    const { w, h } = this.fitRoot();
    const shade = uiNode("settings-shade", this.root, w, h);
    paintRound(shade, PALETTE.shade, 0);
    shade.on(Node.EventType.TOUCH_END, (event: { propagationStopped: boolean }) => {
      event.propagationStopped = true;
      this.settingsOpen = false;
      this.showTitle();
    });
    const panel = uiNode("settings", shade, 460, 280);
    panel.on(Node.EventType.TOUCH_END, (event: { propagationStopped: boolean }) => {
      event.propagationStopped = true;
    });
    place(panel, 0, -40);
    paintRound(panel, PALETTE.white, 28);
    const data = this.progress.load();
    addLabel(panel, COPY.settings, 36, PALETTE.ink, 400, 56).node.setPosition(0, 80, 0);
    this.button(panel, data.musicOn ? ICON.musicOn : ICON.musicOff, 0, 10, 320, 64, () => {
      const next = this.progress.load();
      next.musicOn = !next.musicOn;
      this.progress.save(next);
      this.showTitle();
      this.toggleSettings();
    }, { muted: !data.musicOn });
    this.button(panel, data.sfxOn ? ICON.sfxOn : ICON.sfxOff, 0, -70, 320, 64, () => {
      const next = this.progress.load();
      next.sfxOn = !next.sfxOn;
      this.progress.save(next);
      this.showTitle();
      this.toggleSettings();
    }, { muted: !data.sfxOn });
  }

  private continueGame(): void {
    const data = this.progress.load();
    if (data.resume && this.progress.isUnlocked(data.resume.levelId)) {
      this.playLevel(data.resume.levelId, data.resume);
      return;
    }
    this.playLevel(Math.min(data.unlockedLevel, this.pack.levels.length || 1));
  }

  private showSelect(): void {
    this.leavePlay();
    this.screen = "select";
    const { w, h } = this.fitRoot();
    clear(this.root);
    const bg = uiNode("sky", this.root, w, h);
    paintRound(bg, PALETTE.sky, 0);
    const title = addLabel(this.root, COPY.title, 40, PALETTE.ink, w - 40, 56);
    place(title.node, 0, h / 2 - 48);
    this.button(this.root, ICON.back, -w / 2 + 48, h / 2 - 48, 56, 56, () => this.showTitle());
    const cols = 5;
    const gap = 12;
    const rows = Math.ceil(this.pack.levels.length / cols);
    const cell = Math.max(
      56,
      Math.min(
        120,
        Math.floor((w - 48 - gap * (cols - 1)) / cols),
        Math.floor((h - 160 - gap * (rows - 1)) / rows),
      ),
    );
    const gridW = cols * cell + (cols - 1) * gap;
    const gridH = rows * cell + (rows - 1) * gap;
    const originX = -gridW / 2 + cell / 2;
    const top = h / 2 - 96;
    const bottom = -h / 2 + 24;
    const mid = (top + bottom) / 2;
    const originY = mid + gridH / 2 - cell / 2;
    this.pack.levels.forEach((level, index) => {
      const col = index % cols;
      const row = Math.floor(index / cols);
      const unlocked = this.progress.isUnlocked(level.id);
      const node = uiNode(`level-${level.id}`, this.root, cell, cell);
      place(node, originX + col * (cell + gap), originY - row * (cell + gap));
      paintKidShell(node, unlocked ? "sun" : "locked");
      const label = addLabel(node, unlocked ? String(level.id) : "·", unlocked ? 36 : 28, PALETTE.ink, cell - 8, cell - 8);
      place(label.node, 0, 2);
      if (unlocked) {
        bindKidPress(node, () => {
          this.sfxOne("tap", 0.45);
          this.playLevel(level.id);
        });
      }
    });
  }

  private playLevel(id: number, resume?: ResumeState): void {
    const level = this.pack.levels.find((item) => item.id === id);
    if (!level || !this.progress.isUnlocked(id)) {
      this.showSelect();
      return;
    }
    this.stopRuns();
    this.celebrated = false;
    this.level = level;
    this.session = new Session(level);
    this.sawLeave = false;
    this.sawRotate = false;
    if (resume && this.resumeFits(level, resume)) {
      this.session.restore(
        { sheep: resume.sheep, rotatesLeft: resume.rotatesLeft, pen: resume.pen },
        resume.undo,
      );
      this.sawLeave = resume.pen.length > 0;
      this.sawRotate = resume.rotatesLeft < level.maxRotates;
    }
    this.screen = "play";
    this.refreshScreenMetrics();
    this.ads?.mountBanner();
    this.renderPlay();
    this.persist();
  }

  private resumeFits(level: LevelDef, resume: ResumeState): boolean {
    if (resume.levelId !== level.id) return false;
    const ids = new Set(level.sheep.map((sheep) => sheep.id));
    if (resume.sheep.length + resume.pen.length !== level.sheep.length) return false;
    const seen = new Set<string>();
    for (const sheep of resume.sheep) {
      if (!ids.has(sheep.id) || seen.has(sheep.id)) return false;
      if (sheep.r < 0 || sheep.c < 0 || sheep.r >= level.height || sheep.c >= level.width) return false;
      seen.add(sheep.id);
    }
    for (const id of resume.pen) {
      if (!ids.has(id) || seen.has(id)) return false;
      seen.add(id);
    }
    return seen.size === ids.size;
  }

  private renderPlay(): void {
    this.stopRuns();
    if (!this.session || !this.level || this.screen !== "play") return;
    const session = this.session;
    const level = this.level;
    const { w, h } = this.fitRoot();
    clear(this.root);
    this.sheepNodes.clear();
    const bg = uiNode("sky", this.root, w, h);
    paintRound(bg, PALETTE.sky, 0);
    const layout = layoutPlay({
      screenW: w,
      screenH: h,
      cols: level.width,
      rows: level.height,
      bannerHeight: this.bannerDesign,
      safeBottom: wechatSafeBottomPx() * this.frameScale(),
    });
    const meadowH = Math.max(0, h - layout.pen.h);
    const meadow = uiNode("meadow", this.root, w, meadowH);
    place(meadow, 0, rectCenter({ x: 0, y: layout.pen.h, w, h: meadowH }, w, h).y);
    paintRound(meadow, new Color(182, 220, 122, 255), 0);
    this.drawPaths(layout, w, h);
    this.drawPen(layout, w, h, session);
    this.drawToolbar(layout, w, h, session, level);
    this.drawBoard(layout, w, h, session, level);
    this.drawGrass(layout, w, h);
    if (this.runs.size === 0 && session.isStuck()) this.showModal(COPY.stuck, false);
    else if (session.suggestRotate()) {
      const hint = addLabel(this.root, COPY.tryRotate, 28, PALETTE.ink, w - 80, 40);
      const center = rectCenter(
        { x: 40, y: layout.board.y - 36, w: w - 80, h: 36 },
        w,
        h,
      );
      place(hint.node, center.x, center.y);
    }
  }

  private drawPen(layout: PlayLayout, w: number, h: number, session: Session): void {
    const center = rectCenter(layout.pen, w, h);
    const pen = uiNode("pen", this.root, layout.pen.w, layout.pen.h);
    place(pen, center.x, center.y);
    paintRound(pen, new Color(198, 220, 120, 255), 18);
    this.penLabel = addLabel(pen, `${COPY.pen} ${this.runs.arrived(session.pen).length}`, 28, PALETTE.ink, layout.pen.w - 24, 36);
    this.penLabel.node.setPosition(0, layout.pen.h / 2 - 24, 0);
    const railH = Math.max(52, layout.pen.h * 0.4);
    const shown = session.pen.slice(-6);
    const icon = Math.min(56, Math.max(36, layout.pen.h * 0.28));
    shown.forEach((id, index) => {
      const happy = this.frames.get("sheep_happy_D");
      const node = happy ? addSprite(pen, happy, icon, icon) : uiNode(id, pen, icon, icon);
      if (!happy) paintRound(node, PALETTE.cream, 16);
      const span = shown.length * (icon + 4);
      place(node, -span / 2 + icon / 2 + index * (icon + 4), -layout.pen.h / 2 + railH + icon * 0.15);
      const popped = index === shown.length - 1 ? 1.08 : 1;
      node.setScale(0.2, 0.2, 1);
      tween(node)
        .to(0.28, { scale: new Vec3(popped, popped, 1) }, { easing: "backOut" })
        .start();
    });
    this.drawFence(pen, layout, session.isWin());
  }

  private drawPaths(layout: PlayLayout, w: number, h: number): void {
    paintRoad(this.root, w, h, layout.paths);
  }

  private drawFence(pen: Node, layout: PlayLayout, closed: boolean): void {
    const frame = this.frames.get("pen");
    const railH = Math.max(52, layout.pen.h * 0.4);
    const panelW = railH * 0.9;
    const step = panelW * 0.74;
    const leftGate = layout.paths.left.x + layout.paths.left.w / 2 - layout.pen.x;
    const rightGate = layout.paths.right.x + layout.paths.right.w / 2 - layout.pen.x;
    const gateW = Math.max(36, layout.paths.left.w * 0.92);
    const holeAt = (center: number) =>
      Math.abs(center - leftGate) < gateW * 0.62 || Math.abs(center - rightGate) < gateW * 0.62;
    for (let x = -panelW * 0.2; x < layout.pen.w - panelW * 0.15; x += step) {
      const center = x + panelW / 2;
      if (holeAt(center) && !closed) continue;
      if (!frame) continue;
      const panel = addSprite(pen, frame, panelW, railH);
      place(panel, center - layout.pen.w / 2, -layout.pen.h / 2 + railH / 2);
    }
    if (!closed) {
      for (const gate of [leftGate, rightGate]) {
        const mouth = uiNode("gate", pen, gateW, railH * 0.72);
        place(mouth, gate - layout.pen.w / 2, -layout.pen.h / 2 + railH * 0.36);
        paintRound(mouth, new Color(243, 215, 174, 255), 10);
      }
    }
  }

  private drawToolbar(layout: PlayLayout, w: number, h: number, session: Session, level: LevelDef): void {
    if (layout.toolbar.h < 8) return;
    const center = rectCenter(layout.toolbar, w, h);
    const bar = uiNode("toolbar", this.root, layout.toolbar.w, layout.toolbar.h);
    place(bar, center.x, center.y);
    const audio = this.progress.load();
    const muted = !audio.musicOn && !audio.sfxOn;
    const buttons: Array<{ icon: string; count?: number; muted?: boolean; action: () => void }> = [
      { icon: ICON.undo, action: () => this.onUndo() },
      { icon: ICON.reset, action: () => this.onReset() },
      { icon: ICON.back, action: () => this.showSelect() },
      { icon: muted ? ICON.soundOff : ICON.soundOn, muted, action: () => this.onMute() },
    ];
    if (showRotateButton(level.maxRotates, session.rotatesLeft)) {
      buttons.splice(2, 0, {
        icon: ICON.rotate,
        count: session.rotatesLeft,
        action: () => this.onRotate(),
      });
    }
    const gap = 8;
    const size = Math.max(36, Math.min(56, Math.floor((layout.toolbar.w - gap * (buttons.length - 1)) / buttons.length)));
    buttons.forEach((button, index) => {
      const node = this.button(bar, button.icon, 0, 0, size, size, button.action, { muted: button.muted });
      if (button.count !== undefined) {
        const badge = uiNode("count", node, 22, 22);
        paintRound(badge, PALETTE.white, 11);
        addLabel(badge, String(button.count), 14, PALETTE.ink, 22, 22);
        place(badge, size / 2 - 4, size / 2 - 4);
      }
      const total = buttons.length * size + (buttons.length - 1) * gap;
      place(node, -total / 2 + size / 2 + index * (size + gap), 0);
    });
    const heading = addLabel(this.root, levelTitle(level.id), 22, PALETTE.ink, 160, 28);
    place(heading.node, 0, center.y + layout.toolbar.h / 2 + 16);
  }

  private drawBoard(layout: PlayLayout, w: number, h: number, session: Session, level: LevelDef): void {
    const center = rectCenter(layout.board, w, h);
    const board = uiNode("board", this.root, layout.board.w, layout.board.h);
    place(board, center.x, center.y);
    paintRound(board, new Color(236, 196, 132, 255), 28);
    const cell = layout.cell;
    for (let r = 0; r < level.height; r += 1) {
      for (let c = 0; c < level.width; c += 1) {
        const tile = uiNode(`cell-${r}-${c}`, board, cell - 6, cell - 6);
        place(tile, this.cellX(c, cell, layout.board.w), this.cellY(r, cell, layout.board.h));
        const grass = this.frames.get("grass_cell");
        if (grass) addSprite(tile, grass, cell - 6, cell - 6);
        else paintRound(tile, (r + c) % 2 === 0 ? PALETTE.cellA : PALETTE.cellB, 10);
      }
    }
    for (const obstacle of level.obstacles) {
      const kind = obstacleKind(obstacle);
      const node = addSprite(board, this.frames.get(kind === "hay" ? "obstacle_hay" : "obstacle_rock"), cell - 10, cell - 10);
      place(node, this.cellX(obstacle.c, cell, layout.board.w), this.cellY(obstacle.r, cell, layout.board.h));
    }
    for (const sheep of session.sheep) {
      const frame = this.frames.get(`sheep_idle_${sheep.dir}`);
      const size = Math.round(Math.min(Math.max(8, cell - 8), 112) * 1.62);
      const node = frame ? addSprite(board, frame, size, size) : uiNode(sheep.id, board, size, size);
      if (!frame) paintRound(node, PALETTE.cream, 20);
      const transform = node.getComponent(UITransform);
      transform?.setAnchorPoint(0.5, 0.5);
      place(node, this.cellX(sheep.c, cell, layout.board.w), this.cellY(sheep.r, cell, layout.board.h));
      const dip = sheep.dir === "R" ? 8 : sheep.dir === "L" ? -8 : 0;
      const delay = ((sheep.r * 5 + sheep.c * 3) % 6) * 0.12;
      if (this.turnedId === sheep.id) {
        node.angle = -20;
        node.setScale(0.86, 1.1, 1);
        tween(node)
          .to(0.36, { angle: 0, scale: new Vec3(1, 1, 1) }, { easing: "backOut" })
          .start();
      } else {
        const breathe = tween(node)
          .to(1.15, { scale: new Vec3(1.04, 0.96, 1), angle: dip })
          .to(1.15, { scale: new Vec3(0.98, 1.03, 1), angle: 0 });
        tween(node).delay(delay).repeatForever(breathe).start();
      }
      this.sheepNodes.set(sheep.id, node);
      onTap(node, () => this.onTapSheep(sheep.id));
      if (
        session.selectedId === sheep.id &&
        showRotateButton(level.maxRotates, session.rotatesLeft)
      ) {
        const chip = this.button(board, ICON.rotate, 0, 0, Math.max(40, cell * 0.46), Math.max(40, cell * 0.46), () =>
          this.onRotate(),
        );
        place(
          chip,
          this.cellX(sheep.c, cell, layout.board.w) + cell * 0.28,
          this.cellY(sheep.r, cell, layout.board.h) + cell * 0.28,
        );
      }
    }
    this.drawCoach(board, layout, session, level);
  }

  private drawCoach(board: Node, layout: PlayLayout, session: Session, level: LevelDef): void {
    if (level.tutorial && !this.sawLeave) {
      const hint = addLabel(this.root, COPY.level1Hint, 26, PALETTE.ink, layout.board.w, 40);
      const host = this.visible();
      place(hint.node, 0, rectCenter(layout.board, host.w, host.h).y - layout.board.h / 2 - 28);
      const target = session.sheep.find((sheep) => session.canLeave(sheep.id));
      const finger = this.frames.get("finger");
      if (target && finger) {
        const node = addSprite(board, finger, layout.cell * 0.7, layout.cell * 0.7);
        place(
          node,
          this.cellX(target.c, layout.cell, layout.board.w) + layout.cell * 0.12,
          this.cellY(target.r, layout.cell, layout.board.h) - layout.cell * 0.08,
        );
      }
    }
    if (level.rotateTutorial && !this.sawRotate) {
      const hint = addLabel(this.root, COPY.rotateTutorial, 28, PALETTE.ink, layout.board.w + 40, 44);
      const host = this.visible();
      place(hint.node, 0, rectCenter(layout.board, host.w, host.h).y + layout.board.h / 2 + 28);
    }
  }

  private drawGrass(layout: PlayLayout, w: number, h: number): void {
    const center = rectCenter(layout.grass, w, h);
    const grass = uiNode("grass", this.root, layout.grass.w, layout.grass.h);
    place(grass, center.x, center.y);
    paintRound(grass, PALETTE.grass, 0);
    const blooms = [
      { x: -0.38, y: 0.12, color: new Color(255, 250, 245, 255) },
      { x: -0.16, y: -0.05, color: new Color(255, 176, 196, 255) },
      { x: 0.08, y: 0.16, color: new Color(255, 226, 122, 255) },
      { x: 0.3, y: -0.02, color: new Color(120, 196, 96, 255) },
      { x: 0.42, y: 0.14, color: new Color(232, 96, 104, 255) },
    ];
    blooms.forEach((bloom, index) => {
      const flower = uiNode("bloom", grass, index === 3 ? 14 : 16, index === 3 ? 14 : 16);
      place(flower, layout.grass.w * bloom.x, layout.grass.h * bloom.y);
      paintRound(flower, bloom.color, 8);
    });
  }

  private onTapSheep(id: string): void {
    const session = this.session;
    if (!session || session.busy || this.runs.has(id)) return;
    const result = session.tap(id);
    if (result.kind === "ignored") return;
    if (result.kind === "blocked") {
      this.sfxOne("baa-soft", 0.28, 0.94 + Math.random() * 0.12);
      this.flashBlocked(id, result.sheep.dir);
      const node = this.sheepNodes.get(id);
      const parent = node?.parent;
      if (node && parent) {
        const bubble = addLabel(parent, "嗯？", 22, PALETTE.ink, 64, 32);
        place(bubble.node, node.position.x, node.position.y + 36);
        this.scheduleOnce(() => bubble.node.destroy(), 0.7);
      }
      if (result.blocker && this.level) this.flashBlocker(result.blocker.r, result.blocker.c);
      return;
    }
    if (!this.runs.start(id)) return;
    this.sawLeave = true;
    this.sfxOne("baa", 0.46, 0.94 + Math.random() * 0.12);
    const node = this.sheepNodes.get(id);
    if (!node?.isValid) {
      this.runs.finish(id);
      this.afterRuns();
      return;
    }
    node.off(Node.EventType.TOUCH_END);
    const run = this.frames.get(textureKey("run", result.sheep.dir));
    const sprite = node.getComponent(Sprite);
    if (run && sprite) sprite.spriteFrame = run;
    this.kickDust(node, result.sheep.dir);
    this.sfxOne("trot", 0.7);
    const host = this.fitRoot();
    const layout = layoutPlay({
      screenW: host.w,
      screenH: host.h,
      cols: this.level?.width ?? 1,
      rows: this.level?.height ?? 1,
      bannerHeight: this.bannerDesign,
      safeBottom: wechatSafeBottomPx() * this.frameScale(),
    });
    const epoch = this.epoch;
    const handle = this.runHome(node, result.sheep, layout, host.w, host.h);
    this.stops.push(handle.stop);
    void handle.done.then(() => {
      const index = this.stops.indexOf(handle.stop);
      if (index >= 0) this.stops.splice(index, 1);
      if (epoch !== this.epoch || !this.runs.has(id)) return;
      this.runs.finish(id);
      this.sheepNodes.delete(id);
      if (node.isValid) node.destroy();
      this.sfxOne("enter", 0.42, 0.98 + Math.random() * 0.06);
      this.persist();
      this.afterRuns();
    });
  }

  private flashBlocked(id: string, dir: Sheep["dir"]): void {
    const node = this.sheepNodes.get(id);
    if (!node?.isValid) return;
    const sprite = node.getComponent(Sprite);
    const blocked = this.frames.get(textureKey("blocked", dir));
    const idle = this.frames.get(textureKey("idle", dir));
    if (sprite && blocked) sprite.spriteFrame = blocked;
    shake(node);
    const epoch = this.epoch;
    setTimeout(() => {
      if (epoch !== this.epoch || !sprite?.isValid || this.runs.has(id)) return;
      if (idle && blocked && sprite.spriteFrame === blocked) sprite.spriteFrame = idle;
    }, 240);
  }

  private afterRuns(): void {
    const session = this.session;
    if (!session || this.screen !== "play") return;
    if (this.runs.readyToCelebrate(session.isWin())) {
      this.celebrate();
      return;
    }
    if (this.runs.size === 0) {
      this.renderPlay();
      return;
    }
    this.patchPen();
  }

  private patchPen(): void {
    if (!this.penLabel?.isValid || !this.session) return;
    this.penLabel.string = `${COPY.pen} ${this.runs.arrived(this.session.pen).length}`;
  }

  private patchSheep(id: string, dir: Sheep["dir"]): void {
    const node = this.sheepNodes.get(id);
    const frame = this.frames.get(textureKey("idle", dir));
    const sprite = node?.getComponent(Sprite);
    if (frame && sprite) sprite.spriteFrame = frame;
  }

  private stopRuns(): void {
    this.epoch += 1;
    const stops = this.stops.splice(0, this.stops.length);
    for (const stop of stops) stop();
    this.runs.clear();
  }

  private celebrate(): void {
    if (this.celebrated || !this.session?.isWin() || this.runs.size !== 0 || !this.level) return;
    this.celebrated = true;
    this.session.setBusy(true);
    this.progress.onWin(this.level.id, this.pack.levels.length);
    this.sfxOne("success", 0.5);
    this.drawCelebration();
    this.renderPlay();
    const epoch = this.epoch;
    this.scheduleOnce(() => {
      if (epoch !== this.epoch || !this.session?.isWin() || this.screen !== "play") {
        if (epoch === this.epoch) this.session?.setBusy(false);
        return;
      }
      this.session.setBusy(false);
      this.showModal(COPY.win, true);
    }, 0.7);
  }

  private runHome(node: Node, sheep: Sheep, layout: PlayLayout, screenW: number, screenH: number): { done: Promise<void>; stop: () => void } {
    tween(node).stop();
    node.angle = 0;
    node.setScale(1, 1, 1);
    node.setSiblingIndex(Math.max(0, (node.parent?.children.length ?? 1) - 1));
    const points = homeWaypoints({
      dir: sheep.dir,
      col: sheep.c,
      row: sheep.r,
      cell: layout.cell,
      board: layout.board,
      paths: layout.paths,
      pen: layout.pen,
    });
    const boardCenter = rectCenter(layout.board, screenW, screenH);
    const local = points.map(
      (point) => new Vec3(point.x - screenW / 2 - boardCenter.x, screenH / 2 - point.y - boardCenter.y, 0),
    );
    const paint = (dir: Sheep["dir"]) => {
      const frame = this.frames.get(textureKey("run", dir));
      const sprite = node.getComponent(Sprite);
      if (frame && sprite) sprite.spriteFrame = frame;
    };
    const first = points[0];
    const next = points[1];
    if (first && next) paint(segmentDir(first, next));
    const start = local[0];
    if (start) node.setPosition(start);
    let settled = false;
    let resolveDone = () => {};
    const done = new Promise<void>((resolve) => {
      resolveDone = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
    });
    if (local.length < 2) {
      resolveDone();
      return { done, stop: () => resolveDone() };
    }
    let chain = tween(node)
      .to(0.08, { scale: new Vec3(1.18, 0.8, 1) })
      .to(0.1, { scale: new Vec3(0.92, 1.14, 1) })
      .to(0.08, { scale: new Vec3(1, 1, 1) });
    for (let index = 0; index < local.length - 1; index += 1) {
      const from = points[index]!;
      const to = points[index + 1]!;
      const dist = Math.hypot(to.x - from.x, to.y - from.y);
      const dir = segmentDir(from, to);
      const goal = local[index + 1]!;
      chain = chain.call(() => paint(dir)).to(Math.max(0.17, dist / 240), { position: goal });
    }
    chain.call(() => resolveDone()).start();
    return {
      done,
      stop: () => {
        tween(node).stop();
        resolveDone();
      },
    };
  }

  private kickDust(node: Node, dir: Sheep["dir"]): void {
    const parent = node.parent;
    if (!parent || this.dustCount >= 24) return;
    const step = DELTA[dir];
    for (let index = 0; index < 3; index += 1) {
      if (this.dustCount >= 24) break;
      this.dustCount += 1;
      const puff = uiNode("dust", parent, 18, 12);
      const side = index % 2 === 0 ? 8 : -8;
      place(
        puff,
        node.position.x - step.dc * (6 + index * 8) + (step.dr !== 0 ? side : 0),
        node.position.y + step.dr * (6 + index * 8) + (step.dc !== 0 ? side : 0),
      );
      paintRound(puff, new Color(206, 164, 108, 220), 6);
      const opacity = puff.addComponent(UIOpacity);
      opacity.opacity = 200;
      tween(opacity)
        .delay(index * 0.03)
        .to(0.28, { opacity: 0 })
        .call(() => {
          this.dustCount = Math.max(0, this.dustCount - 1);
          puff.destroy();
        })
        .start();
      tween(puff)
        .to(0.32, {
          position: new Vec3(puff.position.x - step.dc * 28, puff.position.y + step.dr * 28 + 12, 0),
        })
        .start();
    }
  }

  private flashBlocker(r: number, c: number): void {
    const board = this.root.getChildByName("board");
    const level = this.level;
    if (!board || !level) return;
    const transform = board.getComponent(UITransform)!;
    const cell = transform.width / level.width;
    const mark = uiNode("block", board, cell - 8, cell - 8);
    place(mark, this.cellX(c, cell, transform.width), this.cellY(r, cell, transform.height));
    paintRound(mark, new Color(255, 120, 110, 160), 12);
    setTimeout(() => mark.destroy(), 360);
  }

  private onRotate(): void {
    const session = this.session;
    if (!session || session.busy) return;
    const result = session.rotate();
    if (!result.ok) return;
    this.sawRotate = true;
    this.turnedId = session.selectedId;
    this.sfxOne("whoosh", 0.34);
    this.persist();
    if (this.runs.size > 0) {
      if (session.selectedId) this.patchSheep(session.selectedId, result.dir);
      return;
    }
    this.renderPlay();
  }

  private onUndo(): void {
    const session = this.session;
    if (!session || session.busy || !session.undo()) return;
    this.sfxOne("tap", 0.4);
    this.persist();
    this.renderPlay();
  }

  private onReset(): void {
    if (!this.session || this.session.busy) return;
    this.celebrated = false;
    this.session.reset();
    this.sawLeave = false;
    this.sawRotate = false;
    this.sfxOne("tap", 0.4);
    this.persist();
    this.renderPlay();
  }

  private onMute(): void {
    const data = this.progress.load();
    const hearing = data.musicOn || data.sfxOn;
    data.musicOn = !hearing;
    data.sfxOn = !hearing;
    this.progress.save(data);
    this.applyAudio();
    if (this.runs.size === 0) this.renderPlay();
  }

  private showModal(message: string, win: boolean): void {
    const { w, h } = this.visible();
    const shade = uiNode("modal", this.root, w, h);
    paintRound(shade, PALETTE.shade, 0);
    shade.on(Node.EventType.TOUCH_END, (event: { propagationStopped: boolean }) => {
      event.propagationStopped = true;
    });
    const panel = uiNode("panel", shade, Math.min(520, w - 80), 320);
    paintRound(panel, PALETTE.white, 28);
    addLabel(panel, message, 40, PALETTE.ink, 460, 80).node.setPosition(0, 70, 0);
    if (win) {
      const hasNext = this.level !== null && this.level.id < this.pack.levels.length;
      if (hasNext) {
        this.button(panel, ICON.next, 0, -10, 280, 68, () => void this.onNext());
      } else {
        this.button(panel, ICON.home, 0, -10, 280, 68, () => this.showSelect());
      }
      this.button(panel, ICON.replay, 0, -100, 280, 64, () => this.onReset());
    } else {
      this.button(panel, ICON.undo, 0, -10, 280, 68, () => this.onUndo());
      this.button(panel, ICON.reset, 0, -100, 280, 64, () => this.onReset());
    }
  }

  private async onNext(): Promise<void> {
    const current = this.level;
    if (!current) return;
    const clears = this.progress.load().clearCount;
    const modal = this.root.getChildByName("modal");
    modal?.destroy();
    const outcome = await this.ads?.onLeaveSuccess(clears);
    void outcome;
    const nextId = current.id + 1;
    if (nextId > this.pack.levels.length) this.showSelect();
    else this.playLevel(nextId);
  }

  private onGrass(notice: GrassNotice): void {
    const frame = view.getFrameSize();
    const visible = view.getVisibleSize();
    const scale = frame.height > 0 ? visible.height / frame.height : 1;
    this.bannerDesign = notice.kind === "empty" ? 0 : notice.heightPx * scale;
    if (this.screen === "play" && this.session && this.runs.size === 0 && !this.session.busy) this.renderPlay();
  }

  private frameScale(): number {
    const frame = view.getFrameSize();
    const visible = view.getVisibleSize();
    return frame.height > 0 ? visible.height / frame.height : 1;
  }

  private refreshScreenMetrics(): void {
    const next = wechatScreen();
    this.screenMetrics.screenWidth = next.screenWidth;
    this.screenMetrics.screenHeight = next.screenHeight;
  }

  private leavePlay(): void {
    this.stopRuns();
    this.ads?.destroyBanner();
    this.bannerDesign = 0;
  }

  private persist(): void {
    const session = this.session;
    const level = this.level;
    if (!session || !level || session.isWin()) return;
    const data = this.progress.load();
    data.resume = {
      levelId: level.id,
      sheep: session.sheep.map((sheep) => ({ ...sheep })),
      rotatesLeft: session.rotatesLeft,
      pen: session.pen.slice(),
      undo: session.exportHistory(),
    };
    this.progress.save(data);
  }

  private applyAudio(): void {
    const data = this.progress.load();
    if (!this.bgm) return;
    this.bgm.volume = data.musicOn ? 0.24 : 0;
    const clip = this.clips.get("bgm");
    if (data.musicOn && clip) {
      if (this.bgm.clip !== clip) this.bgm.clip = clip;
      if (!this.bgm.playing) this.bgm.play();
    } else if (this.bgm.playing) {
      this.bgm.pause();
    }
  }

  private sfxOne(name: string, volume: number, rate = 1): void {
    const data = this.progress.load();
    if (!data.sfxOn || !this.sfx) return;
    const clip = this.clips.get(name);
    if (!clip) return;
    this.sfx.playbackRate = rate;
    this.sfx.playOneShot(clip, volume);
  }

  private drawCelebration(): void {
    const { w, h } = this.visible();
    const colors = [
      new Color(255, 143, 171, 255),
      new Color(255, 226, 122, 255),
      new Color(142, 208, 255, 255),
      new Color(184, 240, 160, 255),
      new Color(255, 252, 245, 255),
    ];
    for (let index = 0; index < 24; index += 1) {
      const bit = uiNode("confetti", this.root, 8, 12);
      const color = colors[index % colors.length] ?? colors[0]!;
      paintRound(bit, color, 2);
      const x = -w / 2 + ((index * 47) % w);
      place(bit, x, h / 2 - 20);
      tween(bit)
        .to(1.1, { position: new Vec3(x + ((index % 5) - 2) * 16, -h / 2 - 20, 0), angle: 240 })
        .call(() => bit.destroy())
        .start();
    }
  }

  private button(
    parent: Node,
    icon: string,
    x: number,
    y: number,
    w: number,
    h: number,
    action: () => void,
    opts?: { muted?: boolean; hero?: boolean },
  ): Node {
    const node = uiNode(`btn-${icon}`, parent, w, h);
    place(node, x, y);
    const muted = !!opts?.muted;
    paintKidShell(node, toneForIcon(icon), muted);
    const box = Math.min(w, h) * (w > h * 1.6 ? 0.56 : 0.58);
    paintKidIcon(node, icon, box, muted);
    const home = new Vec3(x, y, 0);
    const bob = (): void => {
      if (!opts?.hero || !node.isValid) return;
      tween(node)
        .repeatForever(
          tween(node)
            .to(0.85, { position: new Vec3(x, y + 6, 0) }, { easing: "sineInOut" })
            .to(0.85, { position: home }, { easing: "sineInOut" }),
        )
        .start();
    };
    bob();
    node.on(Node.EventType.TOUCH_START, (event: { propagationStopped: boolean }) => {
      event.propagationStopped = true;
      tween(node).stop();
      tween(node).to(0.08, { position: new Vec3(x, y - 5, 0) }).start();
    });
    node.on(Node.EventType.TOUCH_CANCEL, (event: { propagationStopped: boolean }) => {
      event.propagationStopped = true;
      tween(node).stop();
      tween(node)
        .to(0.22, { position: home }, { easing: "backOut" })
        .call(() => bob())
        .start();
    });
    node.on(Node.EventType.TOUCH_END, (event: { propagationStopped: boolean }) => {
      event.propagationStopped = true;
      tween(node).stop();
      this.sfxOne("tap", 0.35);
      action();
      if (!node.isValid) return;
      tween(node)
        .to(0.22, { position: home }, { easing: "backOut" })
        .call(() => bob())
        .start();
    });
    return node;
  }

  private cellX(c: number, cell: number, boardW: number): number {
    return -boardW / 2 + cell / 2 + c * cell;
  }

  private cellY(r: number, cell: number, boardH: number): number {
    return boardH / 2 - cell / 2 - r * cell;
  }
}
