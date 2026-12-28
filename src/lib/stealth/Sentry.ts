import { MathUtils, Vector3 } from 'three';
import type { NavPoint } from '../navigation/NavGrid';
import type { Ground, Stance } from '../player/CharacterMotor';
import type { SightBlocker } from './lineOfSight';

/** What a sentry can sense. PlayerPresence fits this. */
export interface SentryTarget {
  position: Vector3;
  body: readonly Vector3[];
  stance: Stance;
  speed: number;
  noise: number;
  /** The noise is a shot or a blast, not just a footstep. */
  danger?: boolean;
  light: number;
}

export interface SentrySettings {
  /** Metres at which someone standing is seen in full light and in the dark. */
  litRange: number;
  darkRange: number;
  /** Half the width of the view in degrees, in full light and in the dark. */
  litAngle: number;
  darkAngle: number;
  /** In front of him and this close, light and stance don't help. */
  closeRange: number;
  /** Share of the sight range at which lower stances are seen. */
  crouchFactor: number;
  proneFactor: number;
  /** Share of the sight range at which someone motionless is seen. */
  stillFactor: number;
  /** Seconds between noticing something and turning towards it. */
  reaction: number;
  /** Seconds of staying alert after losing sight of the intruder. */
  alertTime: number;
  /** Metres per second. */
  patrolSpeed: number;
  investigateSpeed: number;
  chaseSpeed: number;
}

export interface PatrolStop extends NavPoint {
  /** Seconds to stand there. */
  wait?: number;
  /** Which way to face while waiting. */
  yaw?: number;
}

/** Leave this out for a sentry who never leaves his post. */
export interface SentryMovement {
  ground: Ground;
  findPath(from: NavPoint, to: NavPoint): NavPoint[];
  /** Visited in order, over and over. */
  patrol?: readonly PatrolStop[];
}

export const DEFAULT_SENTRY_SETTINGS: SentrySettings = {
  litRange: 28,
  darkRange: 5,
  litAngle: 60,
  darkAngle: 35,
  closeRange: 3,
  crouchFactor: 0.7,
  proneFactor: 0.45,
  stillFactor: 0.8,
  reaction: 0.35,
  alertTime: 6,
  patrolSpeed: 1.1,
  investigateSpeed: 1.5,
  chaseSpeed: 3.4,
};

/** calm > suspicious (looks, then goes to check) > alert (certain) > searching > calm */
export type SentryState = 'calm' | 'suspicious' | 'alert' | 'searching';

const SUSPICIOUS = 0.35;
const HEARD = 0.6; // a noise is enough to make him look, never to be certain
const HEARD_MAX = 0.95;
const HOLD = 2.5; // seconds before awareness starts to fade
const FADE = 0.12;
const HEAD_LIMIT = 1.1;
const HEAD_SPEED = 5;
const BODY_SPEED = 2.4;
const LOOK_FIRST = 1.4; // seconds of looking before he walks over to check
const ARRIVED = 0.25;
const ARMS_LENGTH = 1.4; // how close he comes to someone he has found

const turn = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const approach = (from: number, to: number, step: number) => from + MathUtils.clamp(to - from, -step, step);

/** The senses, attention and movement of a guard. Yaw 0 faces +z. */
export class Sentry {
  state: SentryState = 'calm';
  /** 0 is unaware, 1 is certain. */
  awareness = 0;
  sees = false;
  hears = false;
  bodyYaw: number;
  /** Relative to the body. */
  headYaw = 0;
  /** Metres per second he is walking right now. */
  speed = 0;
  /** Position of the eyes. */
  readonly eye: Vector3;
  /** On: he stands and faces the intruder instead of running up to them, such as to shoot. */
  holding = false;
  /** Off: he stays at, or goes back to, his post. */
  patrolling = true;

  private readonly post: Vector3;
  private readonly eyeHeight: number;
  private path: NavPoint[] = [];
  private pathGoal?: NavPoint;
  private stop = 0;
  private waited = 0;
  /** He has reached the place he wanted to check. */
  private checked = false;

  private readonly attention = new Vector3();
  private sinceSensed = Infinity;
  private interestedFor = 0;
  private time = 0;

  constructor(
    /** Position of the eyes at his post. */
    eye: Vector3,
    private readonly postYaw: number,
    readonly settings: SentrySettings = { ...DEFAULT_SENTRY_SETTINGS },
    private readonly movement?: SentryMovement,
  ) {
    this.eye = eye.clone();
    this.post = eye.clone();
    this.eyeHeight = movement ? eye.y - movement.ground.heightAt(eye.x, eye.z) : 0;
    this.bodyYaw = postYaw;
  }

  reset(): void {
    this.state = 'calm';
    this.awareness = 0;
    this.sees = this.hears = false;
    this.bodyYaw = this.postYaw;
    this.headYaw = 0;
    this.sinceSensed = Infinity;
    this.interestedFor = 0;
    this.time = 0;
    this.eye.copy(this.post);
    this.speed = 0;
    this.path = [];
    this.pathGoal = undefined;
    this.stop = 0;
    this.waited = 0;
    this.checked = false;
  }

  /** Metres at which someone can be seen, before cover and direction. */
  sightRange({ light, stance, speed }: Pick<SentryTarget, 'light' | 'stance' | 'speed'>): number {
    const { settings } = this;
    const stanceFactor = { standing: 1, crouching: settings.crouchFactor, prone: settings.proneFactor }[stance];
    const range = MathUtils.lerp(settings.darkRange, settings.litRange, light)
      * stanceFactor * (speed < 0.2 ? settings.stillFactor : 1);
    return Math.max(range, settings.closeRange);
  }

  /** Whether a point is inside the view cone, given how well lit it is. */
  inView(x: number, z: number, light: number): boolean {
    const { settings } = this;
    const dx = x - this.eye.x;
    const dz = z - this.eye.z;
    const close = Math.hypot(dx, dz) <= settings.closeRange;
    const angle = close ? settings.litAngle : MathUtils.lerp(settings.darkAngle, settings.litAngle, light);
    const off = turn(this.bodyYaw + this.headYaw, Math.atan2(dx, dz));
    return Math.abs(off) <= MathUtils.degToRad(angle);
  }

  /** Pass no target when there is nobody to notice. */
  update(delta: number, target: SentryTarget | undefined, blocked: SightBlocker): void {
    this.time += delta;
    this.sinceSensed += delta;
    const sight = target ? this.look(target, blocked) : 0;
    this.sees = sight > 0;
    this.hears = target !== undefined && target.noise > 0
      && Math.hypot(target.position.x - this.eye.x, target.position.z - this.eye.z) <= target.noise;

    if (this.sees) {
      // Someone already on his guard recognises an intruder sooner.
      this.awareness = Math.min(this.awareness + sight * (this.state === 'calm' ? 1 : 1.5) * delta, 1);
    }
    if (this.hears && this.awareness < HEARD_MAX) {
      this.awareness = Math.min(Math.max(this.awareness, HEARD) + 0.3 * delta, HEARD_MAX);
    }
    if (target && (this.sees || this.hears)) {
      this.sinceSensed = 0;
      this.attention.copy(target.position);
      this.checked = false;
    }

    if (this.sees && this.awareness >= 1) this.state = 'alert';
    if (this.state === 'alert') {
      if (this.sinceSensed > this.settings.alertTime) this.state = 'searching';
    } else {
      // He doesn't lose interest before he has been to look.
      if (this.sinceSensed > HOLD && (this.checked || !this.movement)) this.awareness = Math.max(this.awareness - FADE * delta, 0);
      if (this.awareness < SUSPICIOUS) this.state = 'calm';
      else if (this.state === 'calm') this.state = 'suspicious';
    }
    this.act(delta, target);
  }

  /** How fast awareness grows from what he sees, per second. 0 if nothing. */
  private look(target: SentryTarget, blocked: SightBlocker): number {
    const { eye, settings } = this;
    const { x, z } = target.position;
    const distance = Math.hypot(x - eye.x, z - eye.z);
    const range = this.sightRange(target);
    if (distance > range || !this.inView(x, z, target.light)) return 0;
    const visible = target.body.filter((point) => !blocked(eye, point)).length / target.body.length;
    if (visible === 0) return 0;
    if (distance <= settings.closeRange) return 5;
    const closeness = 1 - distance / range;
    return visible * (0.4 + 3.6 * closeness ** 1.5);
  }

  /** Decides where to go and look, then moves. */
  private act(delta: number, target: SentryTarget | undefined): void {
    this.interestedFor = this.state === 'calm' ? 0 : this.interestedFor + delta;
    if (this.state === 'calm') this.keepWatch(delta);
    else if (this.interestedFor >= this.settings.reaction) this.pursue(delta, target);
    else this.brake(delta);
  }

  private keepWatch(delta: number): void {
    const stops = this.movement?.patrol;
    const patrolling = this.patrolling && stops && stops.length > 0;
    const stop: PatrolStop = patrolling ? stops[this.stop % stops.length]! : { x: this.post.x, z: this.post.z, yaw: this.postYaw };
    // Glances left and right, pausing at each side.
    const glance = Math.tanh(Math.sin(this.time * 0.35) * 2.5);
    if (!this.walkTo(stop, this.settings.patrolSpeed, 0, delta)) {
      this.waited = 0;
      this.turnHead(glance * 0.35, 1.2, delta);
      return;
    }
    this.turnBody(stop.yaw ?? this.bodyYaw, delta);
    this.turnHead(glance * 0.55, 1.2, delta);
    this.waited += delta;
    if (patrolling && this.waited >= (stop.wait ?? 0)) {
      this.waited = 0;
      this.stop = (this.stop + 1) % stops.length;
    }
  }

  private pursue(delta: number, target: SentryTarget | undefined): void {
    const { eye, attention, settings } = this;
    const alert = this.state === 'alert';
    let there = false;
    if (!this.holding && (alert || this.interestedFor > LOOK_FIRST)) {
      const near = this.sees && target ? ARMS_LENGTH : 0;
      there = this.walkTo(attention, alert ? settings.chaseSpeed : settings.investigateSpeed, near, delta);
      if (there) this.checked = true;
    } else {
      this.brake(delta);
    }
    const distance = Math.hypot(attention.x - eye.x, attention.z - eye.z);
    const towards = distance > 0.5 ? Math.atan2(attention.x - eye.x, attention.z - eye.z) : this.bodyYaw;
    const lost = this.sinceSensed > 1.5;
    if (there || this.speed === 0) {
      // Standing: face it, or look all around once there is nothing to see.
      const scan = there && lost ? Math.sin(this.time * 0.9) * 1.6 : 0;
      this.turnBody(towards + scan * 0.6, delta);
    }
    const sway = lost ? Math.sin(this.time * 1.3) * 0.7 : 0;
    this.turnHead(MathUtils.clamp(turn(this.bodyYaw, towards) + sway, -HEAD_LIMIT, HEAD_LIMIT), HEAD_SPEED, delta);
  }

  /** Takes a step towards a place. True once within `near` metres of it. */
  private walkTo(goal: NavPoint, speed: number, near: number, delta: number): boolean {
    const { eye, movement } = this;
    if (!movement) return true;
    if (Math.hypot(goal.x - eye.x, goal.z - eye.z) <= Math.max(near, ARRIVED)) {
      this.brake(delta);
      return true;
    }
    const moved = this.pathGoal && Math.hypot(goal.x - this.pathGoal.x, goal.z - this.pathGoal.z) > 0.5;
    if (!this.pathGoal || moved) {
      this.path = movement.findPath({ x: eye.x, z: eye.z }, goal);
      this.pathGoal = { x: goal.x, z: goal.z };
    }
    while (this.path.length > 0 && Math.hypot(this.path[0]!.x - eye.x, this.path[0]!.z - eye.z) <= ARRIVED) {
      this.path.shift();
    }
    const next = this.path[0];
    if (!next) {
      // As close as the route gets. The goal itself may be out of reach.
      this.brake(delta);
      return true;
    }
    const heading = Math.atan2(next.x - eye.x, next.z - eye.z);
    this.turnBody(heading, delta);
    // Turns on the spot before setting off, and slows for corners.
    const aligned = Math.max(Math.cos(turn(this.bodyYaw, heading)), 0) ** 3;
    this.speed = approach(this.speed, speed * aligned, 4 * delta);
    const step = Math.min(this.speed * delta, Math.hypot(next.x - eye.x, next.z - eye.z));
    this.moveTo(eye.x + Math.sin(heading) * step, eye.z + Math.cos(heading) * step);
    return false;
  }

  private brake(delta: number): void {
    this.speed = approach(this.speed, 0, 8 * delta);
    this.pathGoal = undefined;
  }

  private moveTo(x: number, z: number): void {
    this.eye.set(x, this.movement!.ground.heightAt(x, z) + this.eyeHeight, z);
  }

  private turnBody(goal: number, delta: number): void {
    this.bodyYaw += MathUtils.clamp(turn(this.bodyYaw, goal), -BODY_SPEED * delta, BODY_SPEED * delta);
  }

  private turnHead(goal: number, speed: number, delta: number): void {
    this.headYaw = approach(this.headYaw, goal, speed * delta);
  }
}
