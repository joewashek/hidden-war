import { expect, test } from 'vitest';
import { NavGrid, type NavPoint } from './NavGrid';

const wall = { minX: -1, maxX: 1, minZ: -5, maxZ: 5 };
const grid = new NavGrid([wall], { halfExtent: 12 });
const length = (from: NavPoint, path: NavPoint[]) =>
  path.reduce((sum, p, i) => sum + Math.hypot(p.x - (path[i - 1] ?? from).x, p.z - (path[i - 1] ?? from).z), 0);

test('walks straight when nothing is in the way', () => {
  expect(grid.findPath({ x: 4, z: -3 }, { x: 5, z: 6 })).toEqual([{ x: 5, z: 6 }]);
});

test('goes round a wall by a short route that keeps clear of it', () => {
  const from = { x: -4, z: 0 };
  const path = grid.findPath(from, { x: 4, z: 1 });
  expect(path.at(-1)).toEqual({ x: 4, z: 1 });
  expect(path.length).toBeGreaterThan(1);
  expect(length(from, path)).toBeLessThan(15);
  [from, ...path].slice(0, -1).forEach((point, i) => expect(grid.isClear(point, path[i]!)).toBe(true));
});

test('gets as close as it can to a place inside an obstacle', () => {
  const end = grid.findPath({ x: -8, z: 0 }, { x: -0.5, z: 0 }).at(-1)!;
  expect(end.x).toBeGreaterThan(-2.1);
  expect(end.x).toBeLessThan(-1);
});
