import { Group, Vector3, type Texture } from 'three';
import type { FootstepSound } from '@lib/audio/footstepSound';
import type { SoundPlayer } from '@lib/audio/SoundPlayer';
import { Breath } from '@lib/effects/Breath';
import type { NavPoint } from '@lib/navigation/NavGrid';
import type { BoxObstacle } from '@lib/player/boxObstacles';
import type { Ground } from '@lib/player/CharacterMotor';
import type { SightBlocker } from '@lib/stealth/lineOfSight';
import { Sentry, type PatrolStop, type SentrySettings, type SentryTarget } from '@lib/stealth/Sentry';
import type { Shot } from './arms/Arms';
import { WEAPONS } from './arms/weapons';
import { Marksman } from './gunfire/Marksman';
import { stepVariety, type StepSets, type StepSurface } from './player/steps';
import type { Soldier, SoldierAction, SoldierModel } from './soldier/Soldier';
import { HEIGHTS, type SoldierLook } from './soldier/SoldierLook';

export interface GuardOptions {
  /** Where he belongs, and which way he faces there. Yaw 0 faces +z. */
  post: NavPoint & { yaw: number };
  ground: Ground;
  findPath(from: NavPoint, to: NavPoint): NavPoint[];
  blocksSight: SightBlocker;
  /** Leave this out for a guard who stays at his post until something is wrong. */
  patrol?: readonly PatrolStop[];
  look?: Partial<SoldierLook>;
  senses?: SentrySettings;
  /** Picture of a soft puff, for breath that shows in the cold. */
  breath?: Texture;
}

export interface GuardFootsteps {
  sounds: SoundPlayer;
  sets: StepSets;
  /** What he walks on there. Snow everywhere if left out. */
  surfaceAt?(x: number, z: number): StepSurface;
  /** Position of the player's ears. */
  listener: Vector3;
  /** Metres beyond which his steps can't be heard. */
  silentBeyond: number;
  /** 1 if left out. Multiplies how loud his steps are. */
  volume?: number;
}

/** What he needs to shoot. ReturnFire provides it. */
export interface GuardFire {
  /** Whether he may fire along this line now. */
  clear(from: Vector3, to: Vector3): boolean;
  shoot(shot: Shot): void;
}

/** How loud his steps are within 2 m. On the same scale as the player's own (`stepStyle`), and only a little louder. */
const STEPS = { walking: 0.15, running: 0.3, runsFrom: 2.5 };
const EYES = 1.65; // metres up, on a man of normal height
const HALF_WIDTH = 0.18;
const TALL = 1.75;
const POINTING = 1.2; // seconds he points and shouts before going for his rifle
const STAYS_READY = 20; // seconds he keeps his rifle in his hands once he is calm again
const ON_TARGET = 0.15; // radians he may still be turned away from what he shoots at
const UP = new Vector3(0, 1, 0);

/** A guard: what he senses, how he moves, and what you see and hear of him. Add it to the scene itself. */
export class Guard extends Group {
  readonly sentry: Sentry;
  readonly soldier: Soldier;
  /** The space he takes up, to walk into or hide behind. Moves with him. */
  readonly space: BoxObstacle = { minX: 0, maxX: 0, minZ: 0, maxZ: 0 };

  /** Without this he only gives chase. */
  fire?: GuardFire;
  private readonly marksman = new Marksman();
  private steps?: GuardFootsteps & { variety: Record<StepSurface, FootstepSound> };
  private readonly mouth = new Group();
  private readonly breath?: Breath;
  /** He has been shot or is being killed. He senses nothing and is no danger until `reset`. */
  down = false;
  /** Seconds since he raised the alarm, while it still worries him. */
  private alarmed = 0;
  /** Seconds he still keeps his rifle in his hands. 0 is on his back. */
  private armed = 0;
  /** What he was doing last. */
  private action: Partial<SoldierAction> = {};

  constructor(model: SoldierModel, private readonly options: GuardOptions) {
    super();
    const { post, ground, findPath, patrol, look, senses, breath } = options;
    this.soldier = model.create(look);
    this.soldier.ground = ground;
    this.soldier.onStep = () => this.playStep();
    const eyes = ground.heightAt(post.x, post.z) + EYES * HEIGHTS[this.soldier.look.height];
    this.sentry = new Sentry(new Vector3(post.x, eyes, post.z), post.yaw, senses, { ground, findPath, patrol });
    this.add(this.soldier);
    if (breath) {
      this.breath = new Breath(breath);
      this.mouth.add(this.breath);
      this.add(this.mouth);
    }
    this.place();
  }

  /** `target` is whoever he might notice. While `frozen` he stands still and senses nothing. */
  update(delta: number, target?: SentryTarget, frozen = false): void {
    const { sentry, soldier } = this;
    if (this.down) {
      soldier.update(delta, { ...this.action, speed: 0 });
      return;
    }
    const distance = target ? Math.hypot(target.position.x - sentry.eye.x, target.position.z - sentry.eye.z) : Infinity;
    sentry.holding = this.fire !== undefined && sentry.state === 'alert' && sentry.sees && this.marksman.inRange(distance);
    if (!frozen) sentry.update(delta, target, this.options.blocksSight);
    this.place();
    const speed = frozen ? 0 : sentry.speed;
    if (sentry.state === 'alert') this.alarmed += delta;
    else if (sentry.state !== 'searching') this.alarmed = 0;
    const danger = !frozen && sentry.hears && target?.danger === true;
    if (danger || this.alarmed >= POINTING || (this.armed > 0 && sentry.state !== 'calm')) this.takeUpArms();
    else if (!frozen) this.armed = Math.max(this.armed - delta, 0);
    this.action = { speed, mood: sentry.state, headYaw: sentry.headYaw, rifle: this.rifle(frozen) };
    soldier.update(delta, this.action);
    if (target && !frozen) this.shootAt(delta, target);
    this.breathe(delta, speed);
  }

  /** Lets him be heard, once the recordings are there. Changes to `footsteps` later still count. */
  hear(footsteps: GuardFootsteps): void {
    this.steps = Object.assign(footsteps, { variety: stepVariety(footsteps.sets) });
  }

  /** Something is wrong, such as the alarm: he takes his rifle in his hands, and will aim at once when he sees someone. */
  takeUpArms(): void {
    if (!this.down) this.armed = STAYS_READY;
  }

  /** A bullet hits him. `push` is the way it flies. */
  shot(push: Vector3): void {
    if (this.down) return;
    this.giveUp();
    this.soldier.fall(push);
  }

  /** From now on he no longer counts, though he is still on his feet: someone has him from behind. What happens to
   * his body is then up to them. */
  giveUp(): void {
    this.down = true;
    this.sentry.reset();
    Object.assign(this.space, { minX: Infinity, maxX: Infinity, minZ: Infinity, maxZ: Infinity });
    if (this.breath) this.breath.visible = false;
  }

  /** Back to his post, knowing nothing. */
  reset(): void {
    this.alarmed = this.armed = 0;
    this.down = false;
    this.marksman.reset();
    if (this.breath) this.breath.visible = true;
    this.sentry.reset();
    this.soldier.reset();
    this.place();
  }

  dispose(): void {
    this.soldier.dispose();
    this.breath?.material.dispose();
    this.removeFromParent();
  }

  private shootAt(delta: number, target: SentryTarget): void {
    const { sentry, soldier, marksman, fire } = this;
    if (!fire) return;
    if (marksman.rounds === 0) {
      if (soldier.reload()) marksman.reload();
      return;
    }
    const { eye } = sentry;
    const off = Math.atan2(target.position.x - eye.x, target.position.z - eye.z) - sentry.bodyYaw;
    const steady = sentry.holding && sentry.sees && soldier.canFire && Math.cos(off) > Math.cos(ON_TARGET);
    if (!marksman.update(delta, steady)) return;
    // At the middle of what he can see
    const seen = target.body.filter((point) => !this.options.blocksSight(eye, point));
    const at = seen[Math.floor(seen.length / 2)];
    if (!at || !fire.clear(eye, at) || !soldier.fire()) return;
    const direction = marksman.aim(eye, at, target);
    marksman.fired();
    fire.shoot({ from: eye.clone(), direction, muzzle: soldier.muzzle(), weapon: WEAPONS.rifle! });
  }

  /** Taken by surprise he points and shouts first, then goes for his rifle. */
  private rifle(frozen: boolean): SoldierAction['rifle'] {
    if (this.armed === 0) return 'slung';
    return this.sentry.state === 'alert' && !frozen ? 'aim' : 'ready';
  }

  private place(): void {
    const { eye: { x, z }, bodyYaw } = this.sentry;
    const y = this.options.ground.heightAt(x, z);
    this.soldier.position.set(x, y, z);
    this.soldier.rotation.y = bodyYaw;
    Object.assign(this.space, {
      minX: x - HALF_WIDTH, maxX: x + HALF_WIDTH, minZ: z - HALF_WIDTH, maxZ: z + HALF_WIDTH, maxY: y + TALL,
    });
  }

  private breathe(delta: number, speed: number): void {
    if (!this.breath) return;
    // It drifts from his mouth, the way his head is turned.
    this.mouth.rotation.y = this.sentry.bodyYaw + this.sentry.headYaw;
    this.soldier.head.getWorldPosition(this.mouth.position);
    this.mouth.position.add(new Vector3(0, 0.035, 0.13).applyAxisAngle(UP, this.mouth.rotation.y));
    this.breath.update(delta, speed > 2 ? 2 : 1);
  }

  private playStep(): void {
    if (!this.steps) return;
    const { sounds, sets, listener, silentBeyond, variety, volume = 1 } = this.steps;
    const surface = this.steps.surfaceAt?.(this.soldier.position.x, this.soldier.position.z) ?? 'snow';
    const { recordings, volume: level, from } = sets[surface];
    const loud = volume * level * (this.sentry.speed > STEPS.runsFrom ? STEPS.running : STEPS.walking);
    // Duller and quieter with a wall in between.
    const hidden = this.options.blocksSight(listener, this.sentry.eye);
    const { recording, ...options } = variety[surface].next({
      volume: hidden ? loud * 0.5 : loud, rate: 0.93, lowpass: hidden ? 1200 : 9000,
    });
    sounds.play(recordings[recording]!, { ...options, from, position: this.soldier.position, fullVolumeWithin: 2, silentBeyond });
  }
}
