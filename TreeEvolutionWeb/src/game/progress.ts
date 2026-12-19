// Abilities the tree has evolved (port of UTreeProgressComponent). None are obtainable in Step 1.
export class TreeProgress {
  private abilities = new Set<string>();

  setUnlocked(ids: string[]): void {
    this.abilities = new Set(ids);
  }

  /** Empty id = no requirement. */
  has(id: string | undefined): boolean {
    return !id || this.abilities.has(id);
  }

  unlock(id: string): void {
    this.abilities.add(id);
  }

  list(): string[] {
    return [...this.abilities];
  }
}
