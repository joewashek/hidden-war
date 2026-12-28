import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import { CharacterMotor, DEFAULT_MOTOR_SETTINGS, type Ground } from '@lib/player/CharacterMotor';
import { HeightField } from '@lib/terrain/HeightField';
import { Falls } from './Falls';
import { Health } from './Health';

/** Walks towards +x, or another way, and returns the wounds this causes. */
function walk(ground: Ground, seconds: number, { from = [0, 0], towards = [1, 0], jump = false, maxSlope = 45 } = {}) {
  const motor = new CharacterMotor(ground, { ...DEFAULT_MOTOR_SETTINGS, maxSlope });
  const health = new Health();
  const falls = new Falls(motor, health);
  motor.teleport(from[0]!, from[1]!);
  const move = new Vector3(towards[0], 0, towards[1]);
  for (let i = 0; i < seconds * 60; i++) {
    motor.update(1 / 60, { move, stance: 'standing', sprint: false, jump: jump && motor.state === 'grounded' });
    falls.update();
  }
  return { wounds: health.wounds, motor };
}
const ledge = (drop: number): Ground => ({ heightAt: (x) => (x < 1 ? 0 : -drop) });
const slope = (degrees: number, drop: number): Ground => ({ heightAt: (x) => -Math.min(Math.max(x - 1, 0) * Math.tan((degrees * Math.PI) / 180), drop) });

test.each([[2.5, 0], [3.5, 1], [5.5, 1], [6.5, 2], [8.5, 2], [9.5, 3], [40, 3]])('a drop of %d m causes %d wounds', (drop, wounds) => {
  expect(walk(ledge(drop), 6).wounds).toBe(wounds);
});

test('each fall counts, even when the player jumps straight into the next', () => {
  const motor = { fallen: 3.5, state: 'grounded' as 'grounded' | 'airborne' };
  const health = new Health();
  const falls = new Falls(motor, health);
  expect(falls.update()).toBe(1);
  expect(falls.update()).toBe(0);
  Object.assign(motor, { fallen: 0.1, state: 'airborne' });
  falls.update();
  Object.assign(motor, { fallen: 4, state: 'grounded' });
  expect(falls.update()).toBe(1);
  expect(health.wounds).toBe(2);
});

test('nothing hurts before the ground is hit', () => {
  const { wounds, motor } = walk(ledge(500), 3);
  expect(motor.state).toBe('airborne');
  expect(wounds).toBe(0);
});

test('hopping about and small ledges one after another are harmless', () => {
  expect(walk({ heightAt: () => 0 }, 20, { jump: true }).wounds).toBe(0);
  expect(walk({ heightAt: (x) => -1.2 * Math.floor(x / 3) }, 20).wounds).toBe(0);
});

test('tumbling down a cliff face kills, a short slide or a walkable hill does not hurt', () => {
  expect(walk(slope(72, 40), 20).wounds).toBe(3);
  expect(walk(slope(55, 5), 10).wounds).toBe(0);
  expect(walk(slope(40, 60), 60).wounds).toBe(0);
});

describe('the gorge at Vemork', () => {
  const folder = 'public/assets/terrain/';
  const file = readFileSync(`${folder}vemork.bin`);
  const field = new HeightField({ ...JSON.parse(readFileSync(`${folder}vemork.json`, 'utf8')), samples: new Uint16Array(file.buffer, file.byteOffset, file.byteLength / 2) });
  /** The easiest line in docs/missions/vemork.md, between the river and the plant. */
  const route = [[200, -248], [195, -199], [146, -193], [98, -158], [49, -109], [0, -60]] as const;

  test.each([['up', route], ['down', [...route].reverse()]] as const)('the way %s is safe', (_, points) => {
    const motor = new CharacterMotor(field, { ...DEFAULT_MOTOR_SETTINGS, maxSlope: 52 });
    const health = new Health();
    const falls = new Falls(motor, health);
    motor.teleport(points[0]![0], points[0]![1]);
    for (const [x, z] of points.slice(1)) {
      const away = () => Math.hypot(motor.position.x - x, motor.position.z - z);
      for (let i = 0; i < 60 * 90 && away() > 1.5; i++) {
        motor.update(1 / 60, { move: new Vector3(x - motor.position.x, 0, z - motor.position.z).normalize(), stance: 'standing', sprint: false, jump: false });
        falls.update();
      }
      expect(away()).toBeLessThan(1.6);
    }
    expect(health.wounds).toBe(0);
  });

  test.each([[100, 0], [150, 0], [200, 3], [250, 3], [300, 3], [350, 3]])('walking off the north side at x = %d causes %d wounds', (x, wounds) => {
    expect(walk(field, 150, { from: [x, -620], towards: [0, 1], maxSlope: 52 }).wounds).toBe(wounds);
  });
});
