import { Vector3 } from 'three';
import { beforeAll, expect, test } from 'vitest';
import type { SentryTarget } from '@lib/stealth/Sentry';
import { Guard } from './Guard';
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
