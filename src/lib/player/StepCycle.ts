/** Turns distance walked into steps. Faster movement means longer steps. */
export class StepCycle {
  /** Steps taken so far. The foot lands each time this passes a whole number. */
  phase = 0;

  /** Returns true when a foot lands. */
  advance(speed: number, delta: number): boolean {
    const stepLength = 0.55 + 0.25 * speed; // metres
    const before = Math.floor(this.phase);
    this.phase += (speed * delta) / stepLength;
    return Math.floor(this.phase) > before;
  }
}
