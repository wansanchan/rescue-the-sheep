import { validateLevel } from "./level";
import { canLeave, clockwise } from "./rules";
import { Session } from "./session";
import type { LevelDef, Sheep } from "./types";

export interface SolutionStep {
  type: "leave" | "rotate";
  sheepId: string;
  /** Facing at the moment of leaving, or the facing after a rotate. */
  dir: Sheep["dir"];
}

/**
 * Search leave order plus remaining clockwise rotates.
 * Obstacles stay put. Returns one solution within maxRotates, or null.
 * The search does not read the designer peel string.
 */
export function solve(level: LevelDef, rotatesBudget?: number): SolutionStep[] | null {
  validateLevel(level);
  const budget = rotatesBudget ?? level.maxRotates;
  if (budget < 0) return null;
  const memo = new Map<string, SolutionStep[] | null>();

  function key(sheep: readonly Sheep[], rotatesLeft: number): string {
    const body = sheep
      .map((item) => `${item.id}:${item.r},${item.c},${item.dir}`)
      .sort()
      .join("|");
    return `${rotatesLeft}#${body}`;
  }

  function dfs(sheep: Sheep[], rotatesLeft: number): SolutionStep[] | null {
    if (sheep.length === 0) return [];
    const stateKey = key(sheep, rotatesLeft);
    if (memo.has(stateKey)) {
      const cached = memo.get(stateKey) ?? null;
      return cached ? cached.map((step) => ({ ...step })) : null;
    }
    const ordered = sheep.slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    for (const candidate of ordered) {
      if (
        !canLeave({
          sheep: candidate,
          flock: sheep,
          obstacles: level.obstacles,
          width: level.width,
          height: level.height,
        })
      ) {
        continue;
      }
      const rest = sheep.filter((item) => item.id !== candidate.id);
      const sub = dfs(rest, rotatesLeft);
      if (sub) {
        const steps: SolutionStep[] = [
          { type: "leave", sheepId: candidate.id, dir: candidate.dir },
          ...sub,
        ];
        memo.set(stateKey, steps);
        return steps.map((step) => ({ ...step }));
      }
    }
    if (rotatesLeft > 0) {
      for (const candidate of ordered) {
        const nextDir = clockwise(candidate.dir);
        const turned = sheep.map((item) =>
          item.id === candidate.id ? { ...item, dir: nextDir } : item,
        );
        const sub = dfs(turned, rotatesLeft - 1);
        if (sub) {
          const steps: SolutionStep[] = [
            { type: "rotate", sheepId: candidate.id, dir: nextDir },
            ...sub,
          ];
          memo.set(stateKey, steps);
          return steps.map((step) => ({ ...step }));
        }
      }
    }
    memo.set(stateKey, null);
    return null;
  }

  return dfs(
    level.sheep.map((item) => ({ ...item })),
    budget,
  );
}

export function countRotates(steps: readonly SolutionStep[]): number {
  return steps.reduce((total, step) => total + (step.type === "rotate" ? 1 : 0), 0);
}

/** Replays a solution on a fresh session. Used to prove the search result is playable. */
export function replaySolution(level: LevelDef, steps: readonly SolutionStep[]): boolean {
  const session = new Session(level);
  for (const step of steps) {
    if (step.type === "leave") {
      const result = session.tap(step.sheepId);
      if (result.kind !== "left" || result.sheep.dir !== step.dir) return false;
    } else {
      session.select(step.sheepId);
      const result = session.rotate();
      if (!result.ok || result.dir !== step.dir) return false;
    }
  }
  return session.isWin() && session.rotatesLeft === level.maxRotates - countRotates(steps);
}
