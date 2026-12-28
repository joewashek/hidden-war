import {
  AdditiveBlending, BoxGeometry, Color, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, SphereGeometry, SpotLight,
  Sprite, SpriteMaterial, Vector3, type Texture,
} from 'three';

const COLOR = new Color(0xe6efff);
const FULL = 1500;
const STAGGER = 0.45; // seconds between one lamp striking and the next

/** Roof floodlights that strike one after another, flickering as they warm up. */
export class Floodlights extends Group {
  readonly lights: SpotLight[] = [];
  private readonly lamps: { light: SpotLight; bulb: Mesh; halo: Sprite }[] = [];
  private litFor = 0;
  private isOn = false;

  constructor(places: readonly { from: Vector3; to: Vector3 }[], glow: Texture) {
    super();
    for (const { from, to } of places) {
      // Always in the scene, at zero when off: adding a light would make three
      // rebuild every material, which stutters just as the alarm goes off.
      const light = new SpotLight(COLOR, 0, 80, 1.05, 0.45, 2);
      light.position.copy(from);
      light.target.position.copy(to);
      light.castShadow = true;
      light.shadow.mapSize.set(1024, 1024);
      light.shadow.camera.near = 1;
      light.shadow.normalBias = 0.05;
      light.shadow.autoUpdate = false;
      const housing = new Mesh(new BoxGeometry(0.5, 0.4, 0.3), new MeshLambertMaterial({ color: 0x24282a }));
      housing.position.copy(from).y += 0.25;
      const bulb = new Mesh(new SphereGeometry(0.16, 10, 8), new MeshBasicMaterial({ color: COLOR, fog: false }));
      bulb.position.copy(from);
      const halo = new Sprite(new SpriteMaterial({
        map: glow, color: COLOR, blending: AdditiveBlending, depthWrite: false, fog: false,
      }));
      halo.position.copy(from).add(new Vector3().subVectors(to, from).setLength(0.3));
      halo.scale.setScalar(7);
      bulb.visible = halo.visible = false;
      this.lights.push(light);
      this.lamps.push({ light, bulb, halo });
      this.add(light, light.target, housing, bulb, halo);
    }
  }

  get on(): boolean {
    return this.isOn;
  }

  set on(on: boolean) {
    if (on === this.isOn) return;
    this.isOn = on;
    this.litFor = 0;
  }

  update(delta: number): void {
    this.litFor += delta;
    this.lamps.forEach(({ light, bulb, halo }, i) => {
      const t = this.isOn ? this.litFor - i * STAGGER : -1;
      let level = 0;
      if (t > 0) {
        const flicker = t < 0.5 && Math.sin(t * 70) * Math.sin(t * 23) > 0.1 ? 0.15 : 1;
        level = Math.min(0.35 + t * 0.6, 1) * flicker;
      }
      light.intensity = FULL * level;
      light.shadow.autoUpdate = level > 0;
      bulb.visible = halo.visible = level > 0;
      halo.material.opacity = 0.7 * level;
    });
  }
}
