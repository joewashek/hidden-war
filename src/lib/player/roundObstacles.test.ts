import { Vector3 } from 'three';
import { expect, test } from 'vitest';
import { CharacterMotor } from './CharacterMotor';
import { RoundObstacles, type RoundObstacle } from './roundObstacles';

const at = (x: number, extra: Partial<RoundObstacle> = {}): RoundObstacle => ({ x, z: 0, radius: 0.2, bottom: 0, top: 10, ...extra });
function run(all: RoundObstacle[], seconds: number, { z = 0, jump = false, sprint = true } = {}) {
  const { resolve, slowdown } = new RoundObstacles(all);
  const motor = new CharacterMotor({ heightAt: () => 0 }, undefined, { obstacles: resolve, slowdown, radius: 0.3 });
  motor.teleport(0, z);
  let closest = Infinity;
  for (let i = 0; i < seconds * 60; i++) {
    motor.update(1 / 60, { move: new Vector3(1, 0, 0), stance: 'standing', sprint, jump: jump && motor.position.x > 1.2 });
    closest = Math.min(closest, Math.hypot(motor.position.x - all[0]!.x, motor.position.z - all[0]!.z));
  }
  return { ...motor.position, closest };
}

test('stops someone running straight at a trunk', () => {
  const { x, closest } = run([at(3)], 2);
  expect(x).toBeLessThan(2.51);
  expect(closest).toBeGreaterThan(0.44);
});

test('lets them slide round it when they are a little to one side', () => {
  expect(run([at(3)], 2, { z: 0.15 }).x).toBeGreaterThan(5);
});

test('slows them in a bush, and only there', () => {
  const free = run([at(50)], 2, { sprint: false }).x;
  const bush = run([at(3, { radius: 1, slowsTo: 0.5 })], 2, { sprint: false }).x;
  expect(bush).toBeLessThan(free - 1.2);
  expect(bush).toBeGreaterThan(4);
});

test('a low rock can be jumped but not walked over', () => {
  const rock = at(3, { top: 0.45 });
  expect(run([rock], 2).x).toBeLessThan(2.51);
  expect(run([rock], 2, { jump: true }).x).toBeGreaterThan(5);
});

test('eases someone out who starts inside, and finds things across cells', () => {
  const { resolve } = new RoundObstacles([at(3.9, { radius: 1 })]);
  const inside = new Vector3(4.2, 0, 0);
  resolve(inside, 0.3);
  expect(inside.x).toBeCloseTo(4.28);
  for (let i = 0; i < 30; i++) resolve(inside, 0.3);
  expect(inside.x).toBeCloseTo(5.2);
});
