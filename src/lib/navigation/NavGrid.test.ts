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

test('works away from the middle of the world, and keeps off places marked as closed', () => {
  const away = new NavGrid([], { halfExtent: 10, center: { x: 100, z: -50 }, closedAt: (x, z) => x > 99 && x < 101 && z < -45 });
  const path = away.findPath({ x: 95, z: -52 }, { x: 105, z: -52 });
  expect(path.at(-1)).toEqual({ x: 105, z: -52 });
  expect(Math.max(...path.map(({ z }) => z))).toBeGreaterThanOrEqual(-45);
});

test('goes to the near side of a fence that nobody can pass', () => {
  const fenced = new NavGrid([{ minX: -20, maxX: 20, minZ: -0.1, maxZ: 0.1 }], { halfExtent: 10 });
  const end = fenced.findPath({ x: -5, z: 6 }, { x: 5, z: -4 }).at(-1)!;
  expect(end.x).toBeCloseTo(5);
  expect(end.z).toBeCloseTo(1, 0);
  expect(end.z).toBeGreaterThan(0.4);
});
