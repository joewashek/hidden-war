import { expect, test } from 'vitest';
import { Recent } from './FrameMeter';

test('knows the usual and the slow ones, and forgets old values', () => {
  const recent = new Recent(100);
  for (let i = 0; i < 50; i++) recent.add(500);
  for (let i = 1; i <= 100; i++) recent.add(i);
  expect(recent.mean).toBeCloseTo(50.5);
  expect(recent.share(0.99)).toBe(100);
  expect(recent.share(0.5)).toBe(51);
  recent.clear();
  expect(recent.mean).toBe(0);
  expect(recent.share(0.99)).toBe(0);
});
