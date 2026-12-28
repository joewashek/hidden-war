import { Color, Vector3 } from 'three';
import type { Particles } from './Particles';

export interface PlumeSettings {
  /** Clouds per second. */
  rate: number;
  /** The way it comes out, in metres per second, before the wind takes it. */
  velocity: readonly [x: number, y: number, z: number];
  /** Width of a cloud when it appears and when it is gone, in metres. */
  size: readonly [number, number];
  life: number;
  color: number;
  opacity: number;
  /** How fast it goes on rising, in metres per second squared. */
  rises: number;
}

/** Thin grey smoke of a stove, for a chimney. */
export const CHIMNEY_SMOKE: PlumeSettings = { rate: 5, velocity: [0, 0.9, 0], size: [0.3, 2.2], life: 6, color: 0x77797d, opacity: 0.32, rises: 0.22 };
/** White steam from a leaking pipe or a vent, gone quickly. */
export const STEAM: PlumeSettings = { rate: 14, velocity: [0, 1.1, 1.5], size: [0.08, 0.9], life: 1.5, color: 0xf2f5f8, opacity: 0.34, rises: 0.5 };

/** Smoke or steam that keeps coming from one place. Draws into particles that others can share. */
export class Plume {
  private due = 0;

  /** The particles need a sheet of 4 x 4 pictures, such as smokeSheet. */
  constructor(private readonly particles: Particles, private readonly place: Vector3, private readonly settings: PlumeSettings) {}

  update(delta: number): void {
    const { rate, velocity, size, life, color, opacity, rises } = this.settings;
    // Not a crowd at once after a pause
    this.due = Math.min(this.due + delta * rate, 3);
    for (; this.due >= 1; this.due--) {
      this.particles.emit({
        position: this.place, velocity: new Vector3(...velocity).add(new Vector3().randomDirection().multiplyScalar(0.15)), life: life * (0.75 + Math.random() * 0.5),
        size, color: new Color(color), opacity, fadeIn: 0.12, fadeOut: 0.75, gravity: -rises, drag: 0.7, spin: Math.random() * 0.8 - 0.4, frames: 12,
      });
    }
  }
}

/** Loose snow thrown up by a foot. `strength` is 1 for a running step. */
export function kickSnow(particles: Particles, foot: Vector3, forward: Vector3, strength: number): void {
  for (let i = 0; i < 1 + strength * 3; i++) {
    particles.emit({
      position: foot, velocity: forward.clone().multiplyScalar(0.5 * strength).add(new Vector3(Math.random() - 0.5, 0.5 + Math.random() * 0.7, Math.random() - 0.5).multiplyScalar(strength)),
      life: 0.45 + Math.random() * 0.3, size: [0.06, 0.16 + 0.24 * strength], color: new Color(0xffffff), opacity: 0.45, fadeOut: 0.8, gravity: 2.5, drag: 2, frames: 14,
    });
  }
}
