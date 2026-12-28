import { Vector3 } from 'three';
import { expect, test } from 'vitest';
import { lineLoudness } from './lineLoudness';

const line = Array.from({ length: 251 }, (_, i) => ({ x: i * 4 - 500, y: 0, z: 0, share: 1 }));
const from = new Vector3();
const heard = (x: number, y: number, z: number, points = line) => lineLoudness(points, 4, new Vector3(x, y, z), 10, 200, from);

test('is about full beside it, fades with distance and height, and ends', () => {
  expect(heard(0, 1.7, 0)).toBeGreaterThan(0.85);
  const steps = [0, 20, 50, 100, 150].map((away) => heard(0, 1.7, away));
  for (let i = 1; i < steps.length; i++) expect(steps[i]!).toBeLessThan(steps[i - 1]!);
  expect(heard(0, 100, 0)).toBeCloseTo(heard(0, 0, 100));
  expect(heard(0, 0, 201)).toBe(0);
});

test('comes from the loud part', () => {
  heard(0, 0, 30, line.map((point) => ({ ...point, share: point.x > 60 ? 1 : 0 })));
  expect(from.x).toBeGreaterThan(60);
  heard(0, 0, 30);
  expect(from.x).toBeCloseTo(0);
});
