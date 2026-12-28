import { Color, Group, Vector3, type Texture } from 'three';
import { Particles } from './Particles';
import { SheetMarks } from './SheetMarks';
import { bloodSheet, dotSheet } from './sheets';

const GRAVITY = 9.8;
const FRESH = new Color(0x8c0a0a);
const MIST = new Color(0x7a1010);
const STEP = 1 / 60; // seconds between looks at where a drop is
const LONGEST = 2; // seconds a drop is followed
const between = (low: number, high: number) => low + Math.random() * (high - low);

export interface BloodOptions {
  ground: { heightAt(x: number, z: number): number };
  /** Particles with a sheet such as smokeSheet, which others can share. */
  mist: Particles;
}

/** Blood in the air, and the stains it leaves where it lands. */
export class Blood extends Group {
  private readonly sheet: Texture = dotSheet();
  private readonly drops = new Particles({ sheet: this.sheet, most: 220, lit: true });
  private readonly stains = new SheetMarks(bloodSheet(), 160);
  /** Drops still in the air that will leave a stain. */
  private falling: { left: number; x: number; z: number; size: number }[] = [];

  constructor(private readonly options: BloodOptions) {
    super();
    this.add(this.stains, this.drops);
  }

  /** One spurt. `strength` is 1 for the hardest. */
  spurt(from: Vector3, direction: Vector3, strength = 1): void {
    const { ground, mist } = this.options;
    const count = Math.round(10 + 40 * strength);
    for (let i = 0; i < count; i++) {
      const velocity = direction.clone().multiplyScalar(between(0.6, 3) * strength).add(new Vector3().randomDirection().multiplyScalar(0.7 * strength * Math.random()));
      const size = 0.008 + 0.022 * Math.random() ** 3;
      const { left, x, z } = this.landing(from, velocity);
      this.drops.emit({
        position: from, velocity, life: left + 0.05, size: [size, size], color: FRESH, fadeOut: 0, gravity: GRAVITY, stretch: 0.014, floor: ground.heightAt(x, z),
      });
      if (i % 4 === 0) this.falling.push({ left, x, z, size: between(0.06, 0.2) * (0.5 + strength / 2) });
    }
    for (let i = 0; i < 1 + 3 * strength; i++) {
      mist.emit({
        position: from, velocity: direction.clone().multiplyScalar(between(0.4, 1.4) * strength).add(new Vector3().randomDirection().multiplyScalar(0.15)), life: between(0.25, 0.5),
        size: [0.03, between(0.12, 0.26)], color: MIST, opacity: 0.5, fadeOut: 0.8, drag: 4, gravity: 1.5, frames: 10,
      });
    }
  }

  /** A stain on the ground. `size` is its width in metres. */
  stain(x: number, z: number, size: number): void {
    const { ground } = this.options;
    const slope = (dx: number, dz: number) => (ground.heightAt(x + dx, z + dz) - ground.heightAt(x - dx, z - dz)) / 0.2;
    const normal = new Vector3(-slope(0.1, 0), 1, -slope(0, 0.1)).normalize();
    this.stains.stamp(Math.floor(Math.random() * 4), new Vector3(x, ground.heightAt(x, z) + 0.004, z), normal, size);
  }

  /** Cleans everything up. */
  wipe(): void {
    this.falling = [];
    this.stains.wipe();
  }

  update(delta: number): void {
    this.drops.update(delta);
    this.falling = this.falling.filter((drop) => {
      drop.left -= delta;
      if (drop.left > 0) return true;
      this.stain(drop.x, drop.z, drop.size);
      return false;
    });
  }

  dispose(): void {
    this.drops.dispose();
    this.sheet.dispose();
    this.stains.dispose();
    this.removeFromParent();
  }

  private landing({ x, y, z }: Vector3, velocity: Vector3): { left: number; x: number; z: number } {
    const at = (t: number) => ({ left: t, x: x + velocity.x * t, z: z + velocity.z * t });
    for (let t = STEP; t < LONGEST; t += STEP) {
      const place = at(t);
      if (y + velocity.y * t - (GRAVITY / 2) * t * t <= this.options.ground.heightAt(place.x, place.z)) return place;
    }
    return at(LONGEST);
  }
}
