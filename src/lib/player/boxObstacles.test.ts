import { Vector3 } from 'three';
import { expect, test } from 'vitest';
import { boxObstacles } from './boxObstacles';
import { CharacterMotor } from './CharacterMotor';

const wall = boxObstacles([{ minX: 2, maxX: 3, minZ: -5, maxZ: 5 }]);

test('stops at a wall and slides along it', () => {
  const motor = new CharacterMotor({ heightAt: () => 0 }, undefined, { obstacles: wall, radius: 0.3 });
  motor.teleport(0, 0);
  const move = new Vector3(1, 0, 1).normalize();
  for (let i = 0; i < 60; i++) motor.update(1 / 60, { move, stance: 'standing', sprint: true, jump: false });
  expect(motor.position.x).toBeCloseTo(1.7);
  expect(motor.position.z).toBeGreaterThan(3);
});

test('pushes out through the nearest side when inside, and leaves others alone', () => {
  const inside = new Vector3(2.9, 0, 0);
  wall(inside, 0.3);
  expect(inside.x).toBeCloseTo(3.3);
  const outside = new Vector3(0, 0, 0);
  wall(outside, 0.3);
  expect(outside.x).toBe(0);
});
