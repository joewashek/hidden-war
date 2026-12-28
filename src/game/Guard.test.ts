import { Vector3 } from 'three';
import { beforeAll, expect, test } from 'vitest';
import type { PlayOptions, SoundPlayer } from '@lib/audio/SoundPlayer';
import { distanceGain } from '@lib/audio/distanceGain';
import type { SentryTarget } from '@lib/stealth/Sentry';
import { Guard } from './Guard';
import { stepStyle, type StepSet, type StepSets } from './player/steps';
import { loadTestModel } from './soldier/loadTestModel';
import type { SoldierModel } from './soldier/Soldier';

let model: SoldierModel;
beforeAll(async () => {
  model = await loadTestModel();
});

const make = (x: number, z: number, patrol?: { x: number; z: number }[]) => new Guard(model, {
  post: { x, z, yaw: 0 }, patrol, ground: { heightAt: () => 2 }, blocksSight: () => false, findPath: (_, to) => [to],
});
const someone = (x: number, z: number): SentryTarget => ({
  position: new Vector3(x, 2, z), body: [new Vector3(x, 3, z)], stance: 'standing', speed: 1, noise: 0, light: 1,
});
const run = (guard: Guard, seconds: number, target?: SentryTarget) => {
  for (let t = 0; t < seconds; t += 1 / 30) guard.update(1 / 30, target);
};

test('guards share a model but not what they know', () => {
  const near = make(0, 0);
  const far = make(300, 0);
  const intruder = someone(0, 9);
  run(near, 2, intruder);
  run(far, 2, intruder);
  expect(near.sentry.state).toBe('alert');
  expect(far.sentry.state).toBe('calm');
});

test('he takes his rifle off his back once he is certain, and a reset puts everything back', () => {
  const guard = make(5, 0);
  const strap = guard.getObjectByName('rifle-strap')!;
  run(guard, 0.5);
  expect(strap.visible).toBe(true);
  run(guard, 6, someone(5, 9));
  expect(strap.visible).toBe(false);
  guard.reset();
  run(guard, 0.1);
  expect(strap.visible).toBe(true);
  expect(guard.sentry.state).toBe('calm');
  expect(guard.soldier.position.toArray()).toEqual([5, 2, 0]);
});

test('his body and the space he takes up go with him on his round', () => {
  const guard = make(0, 0, [{ x: 0, z: 0 }, { x: 0, z: 6 }]);
  run(guard, 4);
  const { z } = guard.soldier.position;
  expect(z).toBeGreaterThan(1);
  expect((guard.space.minZ + guard.space.maxZ) / 2).toBeCloseTo(z);
});

test('a frozen guard stands still and notices nothing', () => {
  const guard = make(0, 0, [{ x: 0, z: 0 }, { x: 0, z: 6 }]);
  for (let t = 0; t < 3; t += 1 / 30) guard.update(1 / 30, someone(0, 5), true);
  expect(guard.sentry.state).toBe('calm');
  expect(guard.soldier.position.z).toBe(0);
});

test('his steps are quieter than the player\'s own from a few metres away', () => {
  const guard = make(0, 0, [{ x: 0, z: 0 }, { x: 0, z: 9 }]);
  const played: PlayOptions[] = [];
  const sounds = { play: (_: AudioBuffer, options: PlayOptions) => played.push(options) } as unknown as SoundPlayer;
  const set = (volume: number): StepSet => ({ recordings: [{} as AudioBuffer], volume });
  const sets: StepSets = { snow: set(1), wet: set(1), concrete: set(1), metal: set(1), wood: set(1) };
  guard.hear({ sounds, sets, listener: new Vector3(5, 3, 0), silentBeyond: 25 });
  run(guard, 6);
  expect(played.length).toBeGreaterThan(3);
  const own = stepStyle('step', 'standing', 3).volume;
  for (const { volume, fullVolumeWithin, silentBeyond } of played) {
    const at = (metres: number) => volume! * distanceGain(metres, fullVolumeWithin!, silentBeyond!);
    expect(at(1)).toBeGreaterThan(own); // right beside him he is plain to hear
    expect(at(5)).toBeLessThan(own);
    expect(at(10)).toBeLessThan(own / 3);
    expect(at(10)).toBeGreaterThan(0);
  }
});

test('his steps sound like the floor he is on', () => {
  const guard = make(0, 0, [{ x: 0, z: 0 }, { x: 0, z: 9 }]);
  const played: unknown[] = [];
  const sounds = { play: (recording: unknown) => played.push(recording) } as unknown as SoundPlayer;
  const set = (name: string): StepSet => ({ recordings: [name as unknown as AudioBuffer], volume: 1 });
  const sets: StepSets = { snow: set('snow'), wet: set('wet'), concrete: set('concrete'), metal: set('metal'), wood: set('wood') };
  guard.hear({ sounds, sets, listener: new Vector3(5, 3, 0), silentBeyond: 25, surfaceAt: (_, z) => (z > 3 ? 'concrete' : 'snow') });
  run(guard, 6);
  expect(played[0]).toBe('snow');
  expect(played.at(-1)).toBe('concrete');
  expect(new Set(played).size).toBe(2);
});

test('once certain he stands and shoots, works his bolt and reloads; without a rifle to fire he gives chase', () => {
  const armed = make(0, 0);
  const shots: { at: number; z: number }[] = [];
  let time = 0;
  armed.fire = { clear: () => true, shoot: ({ from }) => shots.push({ at: time, z: from.z }) };
  const intruder = someone(0, 12);
  for (; time < 30; time += 1 / 30) armed.update(1 / 30, intruder);
  expect(shots.length).toBeGreaterThan(6);
  expect(shots[0]!.at).toBeGreaterThan(3); // time to get into cover
  for (let i = 1; i < shots.length; i++) expect(shots[i]!.at - shots[i - 1]!.at).toBeGreaterThan(i % 5 ? 1.7 : 4);
  expect(shots.at(-1)!.z).toBeLessThan(3);

  const unarmed = make(0, 0);
  run(unarmed, 8, intruder);
  expect(unarmed.soldier.position.z).toBeGreaterThan(9);
});

test('he holds his fire while a comrade is in the way, and when he cannot see the player', () => {
  const guard = make(0, 0);
  let shots = 0;
  let clear = false;
  guard.fire = { clear: () => clear, shoot: () => shots++ };
  run(guard, 10, someone(0, 12));
  expect(shots).toBe(0);
  clear = true;
  run(guard, 10, someone(0, 80));
  expect(shots).toBe(0);
  // Meanwhile he went to where he last saw the player
  run(guard, 10, someone(0, guard.soldier.position.z + 12));
  expect(shots).toBeGreaterThan(0);
});

/** Seconds from when he can see the player until his first shot, after `before` has prepared him. */
function timeToShoot(before: (guard: Guard) => void): number {
  const guard = make(0, 0);
  let shots = 0;
  guard.fire = { clear: () => true, shoot: () => shots++ };
  before(guard);
  let time = 0;
  for (; shots === 0 && time < 20; time += 1 / 30) guard.update(1 / 30, someone(0, guard.soldier.position.z + 12));
  return time;
}
const noise = (danger: boolean): SentryTarget => ({ ...someone(0, 12), body: [], noise: 90, danger });
const strapped = (guard: Guard) => guard.getObjectByName('rifle-strap')!.visible;

test('a shot or the alarm makes him take up his rifle, so he fires sooner; a footstep does not', () => {
  const footstep = timeToShoot((guard) => {
    guard.update(1 / 30, noise(false));
    run(guard, 1.8);
    expect(guard.sentry.state).toBe('suspicious');
    expect(strapped(guard)).toBe(true);
  });
  const shot = timeToShoot((guard) => {
    guard.update(1 / 30, noise(true));
    run(guard, 1.8);
    expect(guard.sentry.state).toBe('suspicious');
    expect(strapped(guard)).toBe(false);
  });
  const alarm = timeToShoot((guard) => {
    guard.takeUpArms();
    run(guard, 1.8);
    expect(guard.sentry.state).toBe('calm');
    expect(strapped(guard)).toBe(false);
  });
  expect(shot).toBeLessThan(footstep - 2);
  expect(alarm).toBeLessThan(footstep - 1);
});

test('he slings his rifle again some time after everything is calm', () => {
  const guard = make(0, 0);
  guard.takeUpArms();
  run(guard, 15);
  expect(strapped(guard)).toBe(false);
  run(guard, 8);
  expect(strapped(guard)).toBe(true);
});
