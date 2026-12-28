import { AdditiveBlending, DataTexture, Group, LinearFilter, PointLight, RGBAFormat, Sprite, SpriteMaterial } from 'three';

const WIDE = 32;
const TALL = 64;

/** A flame's picture: a drop shape, white low down and orange at its edge and tip. */
function picture(): DataTexture {
  const data = new Uint8Array(WIDE * TALL * 4);
  for (let row = 0; row < TALL; row++) {
    for (let column = 0; column < WIDE; column++) {
      const height = row / (TALL - 1);
      const across = Math.abs((column + 0.5) / WIDE - 0.5) * 2;
      const half = 0.75 * Math.sin(Math.PI * Math.min(height * 0.9 + 0.1, 1)) * (1 - height * 0.55) + 0.001;
      const inside = Math.max(1 - (across / half) ** 2, 0) * Math.min((1 - height) * 5, 1) * Math.min(height * 8, 1);
      const hot = inside * (1 - height * 0.6);
      data.set([255, 110 + 140 * hot, 25 + 190 * hot ** 2, 255 * Math.min(inside * 1.6, 1)], (row * WIDE + column) * 4);
    }
  }
  const texture = new DataTexture(data, WIDE, TALL, RGBAFormat);
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** A small flame, such as a match, that flickers and lights what is near it. Its foot is at the origin. */
export class Flame extends Group {
  private readonly material = new SpriteMaterial({ map: picture(), blending: AdditiveBlending, depthWrite: false, transparent: true });
  private readonly sprite = new Sprite(this.material);
  private readonly light: PointLight;
  private time = 0;
  private burning = 0;

  /** `height` in metres, and how bright its light is. */
  constructor(private readonly height = 0.03, private readonly brightness = 0.35, reach = 4) {
    super();
    this.sprite.center.set(0.5, 0.05);
    this.light = new PointLight(0xffa552, 0, reach, 2);
    this.light.position.y = height * 0.6;
    this.add(this.sprite, this.light);
    this.sprite.visible = false; // never the light: changing the number of lights makes the picture freeze
  }

  /** `lit` says whether it should burn. It flares up at once and dies quickly. */
  update(delta: number, lit: boolean): void {
    if (lit && this.burning === 0) this.time = 0;
    this.time += delta;
    this.burning = Math.min(Math.max(this.burning + (lit ? delta / 0.08 : -delta / 0.12), 0), 1);
    this.sprite.visible = this.burning > 0;
    const flare = 1 + 1.1 * Math.exp(-this.time * 7);
    const flicker = 1 + 0.1 * Math.sin(this.time * 23) + 0.07 * Math.sin(this.time * 41 + 1);
    const size = this.height * this.burning * flare * flicker;
    this.sprite.scale.set(size * 0.5, size, 1);
    this.light.intensity = this.brightness * this.burning * flare * flicker;
  }

  dispose(): void {
    this.material.map?.dispose();
    this.material.dispose();
    this.light.dispose();
  }
}
