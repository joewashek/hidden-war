import { MathUtils, Vector3 } from 'three';
import type { SentryTarget } from '@lib/stealth/Sentry';

export interface MarksmanSettings {
  /** Metres. Nearer than this he runs up to seize the player, and farther away he comes closer first. */
  nearest: number;
  farthest: number;
  /** Seconds of steady aim before his first shot, and before those that follow. */
  aimFirst: number;
  aimNext: number;
  rounds: number;
  /** Degrees: half the angle of the cone his shots land in, at best. */
  steady: number;
  /** Added for his first shot, and less with every shot after it. */
  hasty: number;
  /** Added for someone running at full speed, and for someone in the dark. */
  running: number;
  dark: number;
}

/** The first shot is often only a warning. After that, standing still in the light is a bad idea. */
export const GUARD_AIM: MarksmanSettings = {
  nearest: 3, farthest: 45, aimFirst: 1.1, aimNext: 0.45, rounds: 5, steady: 0.7, hasty: 3.4, running: 2, dark: 1.2,
};

const FORGETS = 4; // seconds without a target until he has to find his aim again
const FULL_SPEED = 5.5; // metres per second

/** When a guard pulls the trigger, and how well he aims. */
export class Marksman {
  rounds: number;
  private aimed = 0;
  private shots = 0;
  private idle = 0;

  constructor(readonly settings: MarksmanSettings = GUARD_AIM) {
    this.rounds = settings.rounds;
  }

  inRange(distance: number): boolean {
    return distance > this.settings.nearest && distance <= this.settings.farthest;
  }

  /** `steady`: his rifle is up and he has the player before it. True when he should fire now. */
  update(delta: number, steady: boolean): boolean {
    this.aimed = steady ? this.aimed + delta : 0;
    this.idle = steady ? 0 : this.idle + delta;
    if (this.idle > FORGETS) this.shots = 0;
    return this.rounds > 0 && this.aimed >= (this.shots === 0 ? this.settings.aimFirst : this.settings.aimNext);
  }

  fired(): void {
    this.rounds--;
    this.shots++;
    this.aimed = 0;
  }

  reload(): void {
    this.rounds = this.settings.rounds;
  }

  reset(): void {
    this.reload();
    this.aimed = this.shots = this.idle = 0;
  }

  /** How far off his next shot can be, in degrees. */
  spread({ speed, light }: Pick<SentryTarget, 'speed' | 'light'>): number {
    const { steady, hasty, running, dark } = this.settings;
    return steady + hasty / (1 + this.shots * 1.5) + running * Math.min(speed / FULL_SPEED, 1) + dark * (1 - light);
  }

  /** The way his bullet flies. */
  aim(from: Vector3, at: Vector3, target: Pick<SentryTarget, 'speed' | 'light'>, random: () => number = Math.random): Vector3 {
    const direction = at.clone().sub(from).normalize();
    const side = new Vector3(-direction.z, 0, direction.x).normalize();
    const up = side.clone().cross(direction);
    const off = Math.tan(MathUtils.degToRad(this.spread(target))) * Math.sqrt(random());
    const way = random() * 2 * Math.PI;
    return direction.addScaledVector(side, Math.cos(way) * off).addScaledVector(up, Math.sin(way) * off).normalize();
  }
}
