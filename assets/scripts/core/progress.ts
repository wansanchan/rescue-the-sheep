import { cloneSheep } from "./level";
import type { Sheep } from "./types";

export const SAVE_KEY = "rescue-sheep-save-v1";

export interface KeyValueStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

export interface ResumeState {
  levelId: number;
  sheep: Sheep[];
  rotatesLeft: number;
  pen: string[];
  undo: Array<{ sheep: Sheep[]; rotatesLeft: number; pen: string[] }>;
}

export interface SaveData {
  unlockedLevel: number;
  musicOn: boolean;
  sfxOn: boolean;
  clearCount: number;
  resume: ResumeState | null;
}

export function defaultSave(): SaveData {
  return {
    unlockedLevel: 1,
    musicOn: true,
    sfxOn: true,
    clearCount: 0,
    resume: null,
  };
}

export class Progress {
  constructor(private readonly io: KeyValueStore) {}

  load(): SaveData {
    const raw = this.io.get(SAVE_KEY);
    if (!raw) return defaultSave();
    try {
      return sanitizeSave(JSON.parse(raw));
    } catch {
      return defaultSave();
    }
  }

  save(data: SaveData): void {
    this.io.set(SAVE_KEY, JSON.stringify(sanitizeSave(data)));
  }

  /** Sequential unlock. Beating level N opens N+1, capped at the pack size. */
  onWin(levelId: number, levelCount: number): SaveData {
    const data = this.load();
    data.clearCount += 1;
    const next = Math.min(levelCount, Math.max(data.unlockedLevel, levelId + 1));
    data.unlockedLevel = next;
    data.resume = null;
    this.save(data);
    return data;
  }

  isUnlocked(levelId: number): boolean {
    return levelId >= 1 && levelId <= this.load().unlockedLevel;
  }
}

function sanitizeSave(raw: unknown): SaveData {
  const base = defaultSave();
  if (!raw || typeof raw !== "object") return base;
  const row = raw as Record<string, unknown>;
  const unlocked = positiveInt(row.unlockedLevel);
  const clearCount = nonNegativeInt(row.clearCount);
  return {
    unlockedLevel: unlocked ?? base.unlockedLevel,
    musicOn: typeof row.musicOn === "boolean" ? row.musicOn : base.musicOn,
    sfxOn: typeof row.sfxOn === "boolean" ? row.sfxOn : base.sfxOn,
    clearCount: clearCount ?? base.clearCount,
    resume: sanitizeResume(row.resume),
  };
}

function sanitizeResume(raw: unknown): ResumeState | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const levelId = positiveInt(row.levelId);
  const rotatesLeft = nonNegativeInt(row.rotatesLeft);
  if (!levelId || rotatesLeft === null || !Array.isArray(row.sheep) || !Array.isArray(row.pen)) {
    return null;
  }
  const sheep = parseSheepList(row.sheep);
  if (!sheep) return null;
  const pen = row.pen.filter((id): id is string => typeof id === "string");
  const undoRaw = Array.isArray(row.undo) ? row.undo : [];
  const undo: ResumeState["undo"] = [];
  for (const entry of undoRaw) {
    if (!entry || typeof entry !== "object") continue;
    const snap = entry as Record<string, unknown>;
    const snapSheep = Array.isArray(snap.sheep) ? parseSheepList(snap.sheep) : null;
    const snapRotates = nonNegativeInt(snap.rotatesLeft);
    if (!snapSheep || snapRotates === null || !Array.isArray(snap.pen)) continue;
    undo.push({
      sheep: snapSheep,
      rotatesLeft: snapRotates,
      pen: snap.pen.filter((id): id is string => typeof id === "string"),
    });
  }
  return { levelId, sheep: cloneSheep(sheep), rotatesLeft, pen, undo };
}

function parseSheepList(raw: unknown[]): Sheep[] | null {
  const sheep: Sheep[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") return null;
    const row = item as Record<string, unknown>;
    if (typeof row.id !== "string") return null;
    if (typeof row.r !== "number" || typeof row.c !== "number") return null;
    if (row.dir !== "U" && row.dir !== "D" && row.dir !== "L" && row.dir !== "R") return null;
    sheep.push({ id: row.id, r: row.r, c: row.c, dir: row.dir });
  }
  return sheep;
}

function positiveInt(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) return null;
  return value;
}

function nonNegativeInt(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) return null;
  return value;
}

export function memoryStore(seed?: string): KeyValueStore & { dump(): Map<string, string> } {
  const map = new Map<string, string>();
  if (seed !== undefined) map.set(SAVE_KEY, seed);
  return {
    get: (key) => (map.has(key) ? map.get(key)! : null),
    set: (key, value) => {
      map.set(key, value);
    },
    dump: () => map,
  };
}
