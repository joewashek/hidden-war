import { Color, Group, PointLight, Vector3, type Texture } from 'three';
import { BulletMarks } from '@lib/effects/BulletMarks';
import { Particles } from '@lib/effects/Particles';
import { ShellCases, type ShellCasesOptions } from '@lib/effects/ShellCases';
import { bitSheet, dotSheet, flashSheet, smokeSheet } from '@lib/effects/sheets';
import type { ThrownCase } from '../arms/Arms';
import type { ShotLook } from '../arms/weapons';
import { SURFACES, type HitSettings, type Surface } from './surfaces';

const FLASH = 0.045; // seconds: two or three pictures
const TRACER_SPEED = 260; // metres per second. Slower than a real bullet, so that it can be seen
const CATCHES_LIGHT = 1.7; // dust in the air is brighter than the wall behind it
const between = (low: number, high: number) => low + Math.random() * (high - low);

/**
 * Everything seen of shooting: flash and smoke, cases, tracers, and what a bullet does where it hits.
 * One of these serves all the weapons of a scene. Every part has a fixed limit, so a long fight costs no
 * more than a short one.
 */
export class Gunfire extends Group {
  /** For other smoke, dust and steam as well. */
  readonly smoke: Particles;
  private readonly flashes: Particles;
  private readonly sparks: Particles;
  private readonly bits: Particles;
  private readonly marks = new BulletMarks();
  private readonly cases: ShellCases;
  private readonly light = new PointLight(0xffb868, 0, 14, 2); // always there, as adding a light makes a pause
  private readonly sheets: Texture[];
  private readonly ground: ShellCasesOptions['ground'];
  private lit = 0;
  private brightness = 0;

  constructor(options: ShellCasesOptions) {
    super();
    const [smoke, flash, dot, bit] = [smokeSheet(), flashSheet(), dotSheet(), bitSheet()];
    this.sheets = [smoke, flash, dot, bit];
    this.smoke = new Particles({ sheet: smoke, grid: 4, most: 220, lit: true });
    this.flashes = new Particles({ sheet: flash, grid: 2, most: 16 });
    this.sparks = new Particles({ sheet: dot, most: 160 });
    this.bits = new Particles({ sheet: bit, grid: 2, most: 160, lit: true });
    this.cases = new ShellCases(options);
    this.ground = options.ground;
    this.add(this.smoke, this.flashes, this.sparks, this.bits, this.marks, this.cases, this.light);
  }

  /** The flash and smoke at a muzzle. */
  shoot(muzzle: Vector3, direction: Vector3, { flash, light, smoke }: ShotLook): void {
    const picture = () => Math.floor(Math.random() * 4);
    const ahead = (metres: number) => muzzle.clone().addScaledVector(direction, metres);
    this.flashes.emit({ position: ahead(flash * 0.1), life: FLASH, size: [flash, flash * 1.15], frame: picture(), fadeOut: 0.4 });
    this.flashes.emit({ position: ahead(flash * 0.4), life: FLASH * 0.8, size: [flash * 0.55, flash * 0.7], frame: picture(), fadeOut: 0.4 });
    for (let i = 0; i < smoke; i++) {
      this.smoke.emit({
        position: ahead(0.04 + i * 0.05), velocity: direction.clone().multiplyScalar(between(0.8, 2.6)).add(this.any(0.25)),
        life: between(0.6, 1.3), size: [0.05, between(0.3, 0.5)], color: new Color(0xb5b8bc), opacity: 0.2, fadeIn: 0.05, fadeOut: 0.85,
        drag: 3.5, gravity: -0.25, spin: between(-0.8, 0.8), frames: 15,
      });
    }
    this.light.position.copy(ahead(0.12));
    this.brightness = light;
    this.lit = FLASH;
  }

  /** A bullet striking something. `normal` points out of it. */
  hit(surface: Surface, point: Vector3, normal: Vector3, direction: Vector3): void {
    const { mark, markSize, dust, bits, sparks }: HitSettings = SURFACES[surface];
    this.marks.mark(mark, point, normal, markSize);
    const floor = this.ground.heightAt(point.x + normal.x * 0.3, point.z + normal.z * 0.3) + 0.01;
    // Bits glance off, dust comes straight out
    const glance = direction.clone().reflect(normal).lerp(normal, 0.55).normalize();
    const start = (metres: number) => point.clone().addScaledVector(normal, metres);
    for (let i = 0; i < dust.count; i++) {
      this.smoke.emit({
        position: start(0.03), velocity: normal.clone().multiplyScalar(dust.speed * between(0.35, 1)).add(this.any(dust.speed * 0.32)),
        life: dust.life * between(0.6, 1.1), size: [dust.size[0], dust.size[1] * between(0.6, 1)], color: new Color(dust.color).multiplyScalar(CATCHES_LIGHT), opacity: dust.opacity,
        fadeOut: 0.8, drag: 3.2, gravity: dust.falls, spin: between(-1, 1), frames: 15,
      });
    }
    for (let i = 0; i < bits.count; i++) {
      this.bits.emit({
        position: start(0.02), velocity: glance.clone().multiplyScalar(bits.speed * between(0.3, 1)).add(this.any(bits.speed * 0.4)).add(new Vector3(0, bits.speed * 0.25, 0)),
        life: between(0.5, 1.1), size: [bits.size * between(0.4, 1), 0].map((size) => size || bits.size * 0.4) as [number, number], color: new Color(bits.color).multiplyScalar(CATCHES_LIGHT), fadeOut: 0.15,
        gravity: 9.8, drag: 0.6, spin: between(-16, 16), frame: (bits.long ? 2 : 0) + (i % 2), floor,
      });
    }
    for (let i = 0; i < sparks; i++) {
      this.sparks.emit({
        position: start(0.01), velocity: glance.clone().multiplyScalar(between(2, 9)).add(this.any(3)), life: between(0.15, 0.7), size: [0.022, 0.008],
        color: new Color(1, between(0.55, 0.85), between(0.2, 0.45)), fadeOut: 0.5, gravity: 9.8, drag: 1.2, stretch: 0.022, floor,
      });
    }
    if (sparks > 8) this.flashes.emit({ position: start(0.03), life: 0.05, size: [0.2, 0.12], frame: Math.floor(Math.random() * 4) });
  }

  /** A bright streak from a muzzle to where the bullet ends. */
  trace(from: Vector3, to: Vector3): void {
    const way = to.clone().sub(from);
    const distance = way.length();
    if (distance < 3) return;
    this.sparks.emit({
      position: from, velocity: way.multiplyScalar(TRACER_SPEED / distance), life: distance / TRACER_SPEED, size: [0.035, 0.035],
      color: new Color(1, 0.72, 0.35), fadeOut: 0, stretch: 0.009,
    });
  }

  eject({ place, velocity, along, length, radius }: ThrownCase): void {
    this.cases.throw(place, velocity, along, length, radius);
  }

  clearMarks(): void {
    this.marks.wipe();
  }

  update(delta: number, wind?: Vector3): void {
    for (const particles of [this.smoke, this.flashes, this.sparks, this.bits]) particles.update(delta, particles === this.smoke ? wind : undefined);
    this.cases.update(delta);
    // Shows for at least one picture, however slow the computer
    this.light.intensity = this.lit > 0 ? this.brightness : 0;
    this.lit -= delta;
  }

  dispose(): void {
    for (const part of [this.smoke, this.flashes, this.sparks, this.bits, this.marks, this.cases]) part.dispose();
    for (const sheet of this.sheets) sheet.dispose();
    this.light.dispose();
    this.removeFromParent();
  }

  private any(size: number): Vector3 {
    return new Vector3().randomDirection().multiplyScalar(size * Math.random());
  }
}
