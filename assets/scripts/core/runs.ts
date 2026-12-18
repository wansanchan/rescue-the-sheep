/**
 * Sheep that have left the grid and are still on the road.
 * Occupancy is cleared when a run starts, so the next sheep can be tapped
 * before this one reaches the pen.
 */
export class RunSet {
  private readonly ids = new Set<string>();

  get size(): number {
    return this.ids.size;
  }

  has(id: string): boolean {
    return this.ids.has(id);
  }

  list(): string[] {
    return [...this.ids];
  }

  /** False when this sheep is already running — a second tap must not start another run. */
  start(id: string): boolean {
    if (this.ids.has(id)) return false;
    this.ids.add(id);
    return true;
  }

  finish(id: string): void {
    this.ids.delete(id);
  }

  clear(): void {
    this.ids.clear();
  }

  /**
   * After undo, reset, or a restore, stop runs whose sheep is back on the
   * board or is no longer in the pen. Sheep still logically home keep running.
   */
  reconcile(onBoard: ReadonlySet<string>, pen: readonly string[]): string[] {
    const home = new Set(pen);
    const cancel: string[] = [];
    for (const id of this.ids) {
      if (onBoard.has(id) || !home.has(id)) cancel.push(id);
    }
    for (const id of cancel) this.ids.delete(id);
    return cancel;
  }

  /** Sheep already inside the pen, not still on the road. */
  arrived(pen: readonly string[]): string[] {
    const home: string[] = [];
    for (const id of pen) {
      if (!this.ids.has(id)) home.push(id);
    }
    return home;
  }

  /** Victory waits until the last runner has entered the pen. */
  readyToCelebrate(won: boolean): boolean {
    return won && this.ids.size === 0;
  }
}
