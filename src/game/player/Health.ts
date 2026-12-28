/** How much the player can take. Wounds don't heal during a mission. */
export class Health {
  wounds = 0;

  /** `most` is the wound that ends it. */
  constructor(readonly most = 3) {}

  get down(): boolean {
    return this.wounds >= this.most;
  }

  hurt(): void {
    this.wounds = Math.min(this.wounds + 1, this.most);
  }

  reset(): void {
    this.wounds = 0;
  }
}
