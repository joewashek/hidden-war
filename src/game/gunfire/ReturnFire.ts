import { Vector3 } from 'three';
import type { PlayOptions } from '@lib/audio/SoundPlayer';
import type { Shot } from '../arms/Arms';
import type { Sound } from '../arms/weapons';
import type { Guard } from '../Guard';
import type { Bullets } from './Bullets';
import type { HitSounds } from './HitSounds';

const SPEED_OF_SOUND = 340; // metres per second
const SHOT = { fullVolumeWithin: 15, silentBeyond: 400 };
const BOLT = { fullVolumeWithin: 2, silentBeyond: 30 };
const BOLT_LATER = 0.5; // seconds: he works it more slowly than the player does
const PASSES = 2.5; // metres from the player's ears within which a bullet is heard going by
const ELBOW_ROOM = 0.5; // metres he wants between his bullet and a comrade

export interface ReturnFireOptions {
  guards: readonly Guard[];
  bullets: Bullets;
  /** From loadWeaponSounds, with the rifle loaded. */
  playSound: (sound: Sound, rate?: number, where?: PlayOptions) => void;
  hits: HitSounds;
  /** Position of the player's ears. */
  ears: Vector3;
  /** A guard fired, which others can hear. */
  onFired?: () => void;
  /** The player was hit. `direction` is the way the bullet flew. */
  onHit: (direction: Vector3) => void;
}

/** Lets guards who are certain of the player shoot at them. */
export class ReturnFire {
  /** Off: they aim, but don't fire. */
  active = true;

  constructor(private readonly options: ReturnFireOptions) {
    for (const guard of options.guards) {
      guard.fire = { clear: (from, to) => this.active && this.clear(guard, from, to), shoot: (shot) => this.shoot(guard, shot) };
    }
  }

  private clear(guard: Guard, from: Vector3, to: Vector3): boolean {
    const way = to.clone().sub(from).setY(0);
    const length = way.length();
    way.normalize();
    return this.options.guards.every((other) => {
      if (other === guard || other.down) return true;
      const seen = other.soldier.position.clone().sub(from).setY(0);
      const along = seen.dot(way);
      return along < 0 || along > length || seen.addScaledVector(way, -along).length() > ELBOW_ROOM;
    });
  }

  private shoot(guard: Guard, shot: Shot): void {
    const { bullets, playSound, hits, ears, onFired, onHit } = this.options;
    const { from, direction, muzzle, weapon } = shot;
    const hit = bullets.fire(shot, guard);
    const position = muzzle.clone();
    const delay = muzzle.distanceTo(ears) / SPEED_OF_SOUND;
    if (weapon.shotSound) playSound(weapon.shotSound, 1, { ...SHOT, position, delay });
    for (const cue of weapon.cycleSounds ?? []) playSound(cue, 1, { ...BOLT, position, delay: cue.at + BOLT_LATER });
    onFired?.();
    if (hit?.player) {
      onHit(direction);
      return;
    }
    const along = ears.clone().sub(from).dot(direction);
    const nearest = from.clone().addScaledVector(direction, along);
    if (along > 0 && along < (hit?.distance ?? Infinity) && nearest.distanceTo(ears) < PASSES) hits.pass(nearest);
  }
}
