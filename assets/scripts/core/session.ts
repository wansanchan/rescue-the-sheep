import { cloneSheep } from "./level";
import {
  canLeave,
  clockwise,
  firstBlocker,
  isStuck,
  isWin,
  suggestRotate,
} from "./rules";
import type { Cell, LevelDef, Sheep } from "./types";

export interface Snapshot {
  sheep: Sheep[];
  rotatesLeft: number;
  pen: string[];
}

export type TapResult =
  | { kind: "left"; sheep: Sheep }
  | { kind: "blocked"; sheep: Sheep; blocker: Cell | null }
  | { kind: "ignored" };

export type RotateResult =
  | { ok: true; dir: Sheep["dir"] }
  | { ok: false; reason: "busy" | "none" | "empty" | "missing" | "unchanged" };

/**
 * Play session for one level. Undo stores the sheep still on the board
 * (position + facing) and the remaining rotate count, plus the pen order
 * so a leave can be reversed.
 */
export class Session {
  readonly level: LevelDef;
  sheep: Sheep[];
  rotatesLeft: number;
  pen: string[];
  selectedId: string | null;
  busy: boolean;
  private readonly undoStack: Snapshot[] = [];

  constructor(level: LevelDef) {
    this.level = level;
    this.sheep = cloneSheep(level.sheep);
    this.rotatesLeft = level.maxRotates;
    this.pen = [];
    this.selectedId = null;
    this.busy = false;
  }

  snapshot(): Snapshot {
    return {
      sheep: cloneSheep(this.sheep),
      rotatesLeft: this.rotatesLeft,
      pen: this.pen.slice(),
    };
  }

  private pushUndo(): void {
    this.undoStack.push(this.snapshot());
  }

  canLeave(id: string): boolean {
    const sheep = this.sheep.find((item) => item.id === id);
    if (!sheep) return false;
    return canLeave({
      sheep,
      flock: this.sheep,
      obstacles: this.level.obstacles,
      width: this.level.width,
      height: this.level.height,
    });
  }

  blocker(id: string): Cell | null {
    const sheep = this.sheep.find((item) => item.id === id);
    if (!sheep) return null;
    return firstBlocker({
      sheep,
      flock: this.sheep,
      obstacles: this.level.obstacles,
      width: this.level.width,
      height: this.level.height,
    });
  }

  select(id: string | null): void {
    if (this.busy) return;
    if (id === null) {
      this.selectedId = null;
      return;
    }
    if (this.sheep.some((sheep) => sheep.id === id)) {
      this.selectedId = id;
    }
  }

  tap(id: string): TapResult {
    if (this.busy) return { kind: "ignored" };
    const sheep = this.sheep.find((item) => item.id === id);
    if (!sheep) return { kind: "ignored" };
    this.selectedId = id;
    const blocker = firstBlocker({
      sheep,
      flock: this.sheep,
      obstacles: this.level.obstacles,
      width: this.level.width,
      height: this.level.height,
    });
    if (blocker) {
      return { kind: "blocked", sheep: { ...sheep }, blocker };
    }
    this.pushUndo();
    const leaving = { ...sheep };
    this.sheep = this.sheep.filter((item) => item.id !== id);
    this.pen = this.pen.concat(id);
    if (this.selectedId === id) this.selectedId = null;
    return { kind: "left", sheep: leaving };
  }

  /** One use turns the selected sheep 90° clockwise and spends one rotate. */
  rotate(): RotateResult {
    if (this.busy) return { ok: false, reason: "busy" };
    if (!this.selectedId) return { ok: false, reason: "none" };
    if (this.rotatesLeft <= 0) return { ok: false, reason: "empty" };
    const sheep = this.sheep.find((item) => item.id === this.selectedId);
    if (!sheep) return { ok: false, reason: "missing" };
    const next = clockwise(sheep.dir);
    if (next === sheep.dir) return { ok: false, reason: "unchanged" };
    this.pushUndo();
    sheep.dir = next;
    this.rotatesLeft -= 1;
    return { ok: true, dir: next };
  }

  undo(): boolean {
    if (this.busy) return false;
    const previous = this.undoStack.pop();
    if (!previous) return false;
    this.sheep = cloneSheep(previous.sheep);
    this.rotatesLeft = previous.rotatesLeft;
    this.pen = previous.pen.slice();
    if (this.selectedId && !this.sheep.some((sheep) => sheep.id === this.selectedId)) {
      this.selectedId = null;
    }
    return true;
  }

  reset(): void {
    this.sheep = cloneSheep(this.level.sheep);
    this.rotatesLeft = this.level.maxRotates;
    this.pen = [];
    this.selectedId = null;
    this.busy = false;
    this.undoStack.length = 0;
  }

  setBusy(busy: boolean): void {
    this.busy = busy;
  }

  exportHistory(): Snapshot[] {
    return this.undoStack.map((snap) => ({
      sheep: cloneSheep(snap.sheep),
      rotatesLeft: snap.rotatesLeft,
      pen: snap.pen.slice(),
    }));
  }

  restore(state: Snapshot, history: readonly Snapshot[]): void {
    this.sheep = cloneSheep(state.sheep);
    this.rotatesLeft = state.rotatesLeft;
    this.pen = state.pen.slice();
    this.selectedId = null;
    this.busy = false;
    this.undoStack.length = 0;
    for (const snap of history) {
      this.undoStack.push({
        sheep: cloneSheep(snap.sheep),
        rotatesLeft: snap.rotatesLeft,
        pen: snap.pen.slice(),
      });
    }
  }

  get undoDepth(): number {
    return this.undoStack.length;
  }

  isWin(): boolean {
    return isWin(this.sheep);
  }

  isStuck(): boolean {
    return isStuck({
      flock: this.sheep,
      obstacles: this.level.obstacles,
      width: this.level.width,
      height: this.level.height,
      rotatesLeft: this.rotatesLeft,
    });
  }

  suggestRotate(): boolean {
    return suggestRotate({
      flock: this.sheep,
      obstacles: this.level.obstacles,
      width: this.level.width,
      height: this.level.height,
      rotatesLeft: this.rotatesLeft,
    });
  }
}
