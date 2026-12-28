import { Sprite, SpriteMaterial, type Texture } from 'three';

/** Breath that shows in the cold. Add it to a head, with its origin at the mouth and +z forward. */
export class Breath extends Sprite {
  private time = Math.random() * 4;

  constructor(puff: Texture) {
    super(new SpriteMaterial({ map: puff, color: 0x9a9080, transparent: true, depthWrite: false }));
  }

  /** `rate` 1 is resting; higher when out of breath. */
  update(delta: number, rate = 1): void {
    this.time += delta * rate;
    const phase = (this.time % 3.9) / 1.8;
    this.visible = phase < 1;
    if (!this.visible) return;
    this.position.set(phase * 0.05, phase * 0.05, 0.04 + phase * 0.22);
    this.scale.setScalar(0.08 + phase * 0.26);
    this.material.opacity = 0.3 * Math.sin(Math.PI * Math.sqrt(phase));
  }
}
