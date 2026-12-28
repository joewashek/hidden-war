import { Color, Group, PointLight, Vector3, type Camera, type Scene, type Texture, type WebGLRenderer } from 'three';
import { Particles } from '@lib/effects/Particles';
import { ScorchMarks } from '@lib/effects/ScorchMarks';
import { bitSheet, dotSheet, fireSheet, flashSheet, smokeSheet } from '@lib/effects/sheets';
import type { Blast, BlastLayer } from './blasts';

/** A door or window of the room that a blast is in. `out` points outwards. */
export interface Opening {
  place: Vector3;
  out: Vector3;
}

interface Coming {
  layer: BlastLayer;
  at: Vector3;
  openings: readonly Opening[];
  /** Seconds until it starts, and how many are still to come. */
  wait: number;
  left: number;
  due: number;
}

const FLASH = 0.07; // seconds
const CATCHES_LIGHT = 1.4;
const between = ([low, high]: readonly [number, number]) => low + Math.random() * (high - low);

/** Everything seen of explosions, drawn in layers. One of these serves a whole scene, with fixed limits. */
export class Explosions extends Group {
  readonly smoke: Particles;
  readonly sparks: Particles;
  private readonly fire: Particles;
  private readonly bits: Particles;
  private readonly flashes: Particles;
  private readonly scorches: ScorchMarks;
  private readonly light = new PointLight(0xffffff, 0, 20, 2);
  private readonly sheets: Texture[];
  private readonly coming: Coming[] = [];
  private shining: { blast: Blast; age: number } | undefined;

  constructor(private readonly ground: { heightAt(x: number, z: number): number }) {
    super();
    const [smoke, fire, dot, bit, flash] = [smokeSheet(), fireSheet(), dotSheet(), bitSheet(), flashSheet()];
    this.sheets = [smoke, fire, dot, bit, flash];
    this.smoke = new Particles({ sheet: smoke, grid: 4, most: 300, lit: true });
    this.fire = new Particles({ sheet: fire, grid: 4, most: 120 });
    this.sparks = new Particles({ sheet: dot, most: 200 });
    this.bits = new Particles({ sheet: bit, grid: 2, most: 160, lit: true });
    this.flashes = new Particles({ sheet: flash, grid: 2, most: 8 });
    this.scorches = new ScorchMarks(ground);
    // Shadows keep the light of a blast indoors where it belongs. They are drawn once for each blast.
    this.light.castShadow = true;
    this.light.shadow.autoUpdate = false;
    this.light.shadow.mapSize.set(512, 512);
    this.light.shadow.camera.near = 0.15;
    this.light.shadow.normalBias = 0.03;
    this.add(this.scorches, this.smoke, this.fire, this.bits, this.sparks, this.flashes, this.light);
  }

  /** Gets everything onto the graphics card, or the first blast would make the picture stutter. Call when the scene is complete. */
  async prepare(renderer: WebGLRenderer, scene: Scene, camera: Camera): Promise<void> {
    for (const sheet of this.sheets) renderer.initTexture(sheet);
    const particles = [this.smoke, this.fire, this.sparks, this.bits, this.flashes];
    for (const one of particles) one.visible = true;
    await renderer.compileAsync(scene, camera);
  }

  /** For a blast in a room, give the openings: dust and smoke come out of them. */
  explode(blast: Blast, at: Vector3, openings: readonly Opening[] = []): void {
    for (const size of [1, 0.6]) {
      this.flashes.emit({ position: at, life: FLASH, size: [blast.flash * size, blast.flash * size * 1.3], frame: Math.floor(Math.random() * 4), fadeOut: 0.5 });
    }
    for (const layer of blast.layers) {
      if (layer.way === 'out' && openings.length === 0) continue;
      this.coming.push({ layer, at: at.clone(), openings, wait: layer.after ?? 0, left: layer.count, due: 0 });
    }
    if (blast.scorch) this.scorches.mark(at.x, at.z, blast.scorch);
    this.light.position.copy(at).y += blast.light.above;
    this.light.color.set(blast.light.color);
    this.light.distance = blast.light.reach;
    this.light.shadow.camera.far = blast.light.reach;
    this.light.shadow.needsUpdate = true;
    this.shining = { blast, age: 0 };
    this.update(0);
  }

  wipe(): void {
    this.scorches.wipe();
    this.coming.length = 0;
  }

  update(delta: number, wind?: Vector3): void {
    for (const one of this.coming) {
      one.wait -= delta;
      if (one.wait > 0) continue;
      one.due += one.layer.during ? (delta / one.layer.during) * one.layer.count : one.left;
      for (; one.due >= 1 && one.left > 0; one.due--, one.left--) this.send(one);
    }
    const going = this.coming.filter((one) => one.left > 0);
    this.coming.splice(0, Infinity, ...going);
    for (const particles of [this.smoke, this.fire, this.sparks, this.bits, this.flashes]) particles.update(delta, particles === this.smoke ? wind : undefined);

    if (!this.shining) return;
    const { brightness, fades, flickers = 0 } = this.shining.blast.light;
    const { age } = this.shining;
    const flicker = age < flickers ? 0.09 * (1 - age / flickers) * (1 + 0.35 * Math.sin(age * 23) + 0.25 * Math.sin(age * 41)) : 0;
    this.light.intensity = brightness * (Math.exp(-age / fades) + flicker);
    this.shining.age += delta;
    if (age > flickers && this.light.intensity < brightness * 0.002) {
      this.light.intensity = 0;
      this.shining = undefined;
    }
  }

  dispose(): void {
    for (const part of [this.smoke, this.fire, this.sparks, this.bits, this.flashes, this.scorches]) part.dispose();
    for (const sheet of this.sheets) sheet.dispose();
    this.light.dispose();
    this.removeFromParent();
  }

  private send({ layer, at, openings }: Coming): void {
    const { kind, way, size, gravity = 0, drag = 0, within = 0, opacity = 1 } = layer;
    const position = new Vector3().randomDirection().multiplyScalar(within * Math.random());
    const velocity = new Vector3().randomDirection();
    if (way === 'up') velocity.set(velocity.x * 0.45, 0.5 + Math.random() * 0.6, velocity.z * 0.45);
    if (way === 'flat') velocity.setY(0).normalize().setY(0.06);
    if (way === 'out') {
      const { place, out } = openings[Math.floor(Math.random() * openings.length)]!;
      position.add(place);
      velocity.multiplyScalar(0.28).add(out);
    } else {
      velocity.y = Math.max(velocity.y, -0.15); // the ground is below
      position.add(at);
    }
    const floor = this.ground.heightAt(position.x, position.z);
    position.y = Math.max(position.y, floor + 0.05);
    velocity.multiplyScalar(between(layer.speed));
    const color = new Color(layer.color ?? 0xffffff);
    if (kind === 'smoke' || kind === 'bits') color.multiplyScalar(CATCHES_LIGHT);
    const scale = 0.7 + Math.random() * 0.5;
    const common = { position, velocity, life: between(layer.life), size: [size[0] * scale, size[1] * scale] as const, color, opacity, gravity, drag };
    if (kind === 'fire') this.fire.emit({ ...common, frames: 15, fadeOut: 0.35, spin: Math.random() * 1.6 - 0.8 });
    if (kind === 'smoke') this.smoke.emit({ ...common, frames: 13, fadeIn: 0.05, fadeOut: 0.75, spin: Math.random() - 0.5 });
    if (kind === 'bits') this.bits.emit({ ...common, frame: Math.floor(Math.random() * 2), fadeOut: 0.1, spin: Math.random() * 24 - 12, floor });
    if (kind === 'sparks') this.sparks.emit({ ...common, stretch: 0.03, fadeOut: 0.5, floor });
  }
}
