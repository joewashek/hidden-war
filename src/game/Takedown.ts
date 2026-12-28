import { Vector3, type PerspectiveCamera } from 'three';
import type { Blood } from '@lib/effects/Blood';
import type { SightBlocker } from '@lib/stealth/lineOfSight';
import type { Arms } from './arms/Arms';
import type { HandsOn } from './arms/HandsOn';
import { TASKS } from './arms/tasks';
import type { Guard } from './Guard';

/** How near the player must be, and how far from straight behind him and from looking at him they may be. */
export const TAKEDOWN = { reach: 1.5, behind: 60, looking: 50, step: 0.6 }; // metres, degrees, degrees, metres up or down
/** Where his throat is once he has been pulled back, seen from where he stood: "caught" in soldier-moves.py. */
const PULLED_BACK = new Vector3(0, 1.475, -0.145);
const DEG = Math.PI / 180;
/** Seconds after the cut, and how hard. */
const SPURTS = [[0, 1], [0.1, 0.8], [0.34, 0.75], [0.62, 0.5], [0.95, 0.35], [1.35, 0.2]] as const;
/** The stain that spreads under him once he lies there: seconds, metres, and stains per second. */
const POOL = { from: 1.7, to: 7, width: 0.22, rate: 4 };

const between = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/** Whether someone at `eye` looking along `ahead` has this guard at their mercy: close behind him, and unnoticed. */
export function atMercy(guard: Guard, eye: Vector3, ahead: Vector3, feet: number): boolean {
  const { sentry, soldier, down } = guard;
  if (down || sentry.sees || sentry.state === 'alert') return false;
  const { x, y, z } = soldier.position;
  if (Math.hypot(x - eye.x, z - eye.z) > TAKEDOWN.reach || Math.abs(y - feet) > TAKEDOWN.step) return false;
  const towards = Math.atan2(x - eye.x, z - eye.z);
  return between(towards, sentry.bodyYaw) < TAKEDOWN.behind * DEG && between(towards, Math.atan2(ahead.x, ahead.z)) < TAKEDOWN.looking * DEG;
}

export interface TakedownOptions {
  arms: Arms;
  hands: HandsOn;
  camera: PerspectiveCamera;
  /** Where the player's feet are. */
  feet: Vector3;
  guards: readonly Guard[];
  blood: Blood;
  blocksSight: SightBlocker;
}

/** Killing a guard from behind with the knife. Pass it every event of `arms.onTask`. */
export class Takedown {
  private readonly ahead = new Vector3();
  private victim?: Guard;
  /** Those whose throat was cut, and for how many seconds. */
  private bleeding: { guard: Guard; time: number }[] = [];

  constructor(private readonly options: TakedownOptions) {}

  /** The guard who can be killed from where the player stands, if any. */
  get within(): Guard | undefined {
    const { arms, hands, camera, feet, guards, blocksSight } = this.options;
    if (hands.busy || arms.ready !== TASKS.silence.with) return undefined;
    camera.getWorldDirection(this.ahead);
    return guards.find((guard) => atMercy(guard, camera.position, this.ahead, feet.y) && !blocksSight(camera.position, guard.sentry.eye));
  }

  /** Returns whether there was a guard to kill. */
  start(): boolean {
    const guard = this.within;
    if (!guard) return false;
    const { soldier } = guard;
    this.victim = guard;
    guard.giveUp();
    soldier.updateMatrixWorld(true);
    this.options.hands.start('silence', soldier.localToWorld(PULLED_BACK.clone()), soldier.rotation.y + Math.PI);
    return true;
  }

  /** Forgets everything, such as when the game starts over. */
  reset(): void {
    this.victim = undefined;
    this.bleeding = [];
    this.options.blood.wipe();
  }

  onTask(event: string): void {
    const { victim } = this;
    if (!victim) return;
    if (event === 'seized') victim.soldier.seize();
    if (event === 'slit') this.bleeding.push({ guard: victim, time: 0 });
    if (event === 'let go') {
      victim.soldier.fall(new Vector3(), 'side');
      this.victim = undefined;
    }
  }

  /** Call after the guards are updated. */
  update(delta: number): void {
    const { blood } = this.options;
    blood.update(delta);
    for (const one of this.bleeding) {
      const { guard: { soldier }, time } = one;
      one.time += delta;
      const now = (at: number) => at >= time && at < one.time;
      for (const [at, strength] of SPURTS) if (now(at)) blood.spurt(soldier.throatNow(), this.spray(soldier.rotation.y), strength);
      if (time < POOL.from || Math.random() > POOL.rate * delta) continue;
      const { x, z } = soldier.throatNow();
      const wide = POOL.width * ((time - POOL.from) / (POOL.to - POOL.from));
      const [away, around] = [wide * Math.sqrt(Math.random()), Math.random() * 2 * Math.PI];
      blood.stain(x + Math.cos(around) * away, z + Math.sin(around) * away, 0.14 + wide);
    }
    this.bleeding = this.bleeding.filter(({ time }) => time < POOL.to);
  }

  /** Forwards, and to the side the knife was drawn, where the player sees it. */
  private spray(yaw: number): Vector3 {
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    const right = 0.25 + Math.random() * 0.7;
    return new Vector3(sin - cos * right, 0.35 + Math.random() * 0.35, cos + sin * right).normalize();
  }
}
