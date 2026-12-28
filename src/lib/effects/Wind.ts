import { Vector3 } from 'three';

/** Wind that rises and falls in gusts, for everything that moves or sounds with it. Call `update()` every frame. */
export class Wind {
  /** Metres per second between gusts. */
  speed: number;
  /** Direction and speed right now. Level. */
  readonly velocity = new Vector3();
  /** How hard it gusts right now, 0 to 1. */
  gust = 0;
  private readonly direction: Vector3;
  private time = 0;

  constructor({ speed = 4, direction = new Vector3(1, 0, 0) } = {}) {
    this.speed = speed;
    this.direction = direction.clone().setY(0).normalize();
    this.update(0);
  }

  update(delta: number): void {
    this.time += delta;
    const t = this.time;
    // Waves that never line up again: some gusts are long, some short, and there are lulls
    const wave = 0.5 + 0.28 * Math.sin(t * 0.37) + 0.2 * Math.sin(t * 0.83 + 1) + 0.12 * Math.sin(t * 2.1 + 2);
    const clamped = Math.min(Math.max(wave, 0), 1);
    this.gust = clamped * clamped * (3 - 2 * clamped);
    const turn = 0.25 * Math.sin(t * 0.21) + 0.12 * Math.sin(t * 0.9);
    const now = this.speed * (0.5 + this.gust * 1.5);
    const { x, z } = this.direction;
    this.velocity.set(x * Math.cos(turn) - z * Math.sin(turn), 0, x * Math.sin(turn) + z * Math.cos(turn)).multiplyScalar(now);
  }
}
