import { Color, Group, Mesh, MeshLambertMaterial, TubeGeometry, Vector3, type Curve } from 'three';
import { Flame } from './Flame';
import type { Particles } from './Particles';

export interface BurningFuseOptions {
  /** In world space, from the end that is lit to the charge. */
  path: Curve<Vector3>;
  seconds: number;
  radius?: number;
  /** For sparks and smoke. Leave out for a bare flame. */
  sparks?: Particles;
  smoke?: Particles;
}

const STEPS = 120;
const SIDES = 6;
const HURRY = 5; // seconds before the end from which it spits harder

/** A cord that burns away behind its sparks, so that the player can see how long is left. */
export class BurningFuse extends Group {
  private readonly cord: Mesh<TubeGeometry, MeshLambertMaterial>;
  private readonly flame = new Flame(0.03, 0.25, 3);
  private burnt = -1;
  private due = 0;

  constructor(private readonly options: BurningFuseOptions) {
    super();
    this.cord = new Mesh(new TubeGeometry(options.path, STEPS, options.radius ?? 0.0028, SIDES), new MeshLambertMaterial({ color: 0x2a2724 }));
    this.cord.castShadow = true;
    this.add(this.cord, this.flame);
  }

  light(): void {
    if (this.burnt < 0) this.burnt = 0;
  }

  get burning(): boolean {
    return this.burnt >= 0 && this.burnt < this.options.seconds;
  }

  /** Close to the end, where it spits harder. */
  get hurrying(): boolean {
    return this.left < HURRY;
  }

  /** Where it burns now. */
  get spark(): Vector3 {
    return this.flame.position;
  }

  /** Seconds until it reaches the charge. */
  get left(): number {
    return this.options.seconds - Math.max(this.burnt, 0);
  }

  /** Gone at once, such as in a blast. Don't hide the fuse instead: its light must stay in the scene. */
  destroy(): void {
    this.burnt = this.options.seconds;
    this.cord.visible = false;
  }

  reset(): void {
    this.burnt = -1;
    this.cord.visible = true;
    this.due = 0;
    this.cord.geometry.setDrawRange(0, Infinity);
  }

  /** Returns true once, when it has burnt down. */
  update(delta: number): boolean {
    const { path, seconds, sparks, smoke } = this.options;
    const wasBurning = this.burning;
    if (wasBurning) this.burnt += delta;
    const part = Math.min(Math.max(this.burnt / seconds, 0), 1);
    if (wasBurning) {
      this.cord.geometry.setDrawRange(Math.floor(part * STEPS) * SIDES * 6, Infinity);
      path.getPointAt(part, this.flame.position);
      const hurry = this.hurrying ? 2.2 : 1;
      this.due = Math.min(this.due + delta * 38 * hurry, 8);
      const back = path.getTangentAt(part).negate();
      for (; this.due >= 1; this.due--) {
        sparks?.emit({
          position: this.flame.position, velocity: back.clone().multiplyScalar(0.5).add(new Vector3().randomDirection().multiplyScalar(0.3 + Math.random() * 0.9 * hurry)),
          life: 0.1 + Math.random() * 0.25, size: [0.012, 0.004], color: new Color(1, 0.7 + Math.random() * 0.2, 0.35), gravity: 5, drag: 2, stretch: 0.02,
        });
        if (Math.random() < 0.12) {
          smoke?.emit({
            position: this.flame.position, velocity: new Vector3(0, 0.35, 0), life: 1.2 + Math.random(), size: [0.02, 0.22], color: new Color(0xa8abb0), opacity: 0.2,
            fadeIn: 0.1, fadeOut: 0.8, gravity: -0.15, drag: 1, frames: 14,
          });
        }
      }
    }
    this.flame.update(delta, this.burning);
    return wasBurning && !this.burning;
  }

  dispose(): void {
    this.cord.geometry.dispose();
    this.cord.material.dispose();
    this.flame.dispose();
    this.removeFromParent();
  }
}
