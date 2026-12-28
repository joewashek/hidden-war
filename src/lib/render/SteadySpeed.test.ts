import { expect, test } from 'vitest';
import { SteadySpeed } from './SteadySpeed';

/** A card that needs `fixed` ms and `dots` ms more for a full picture. */
const settle = (speed: SteadySpeed, fixed: number, dots: number) => {
  const scales: number[] = [];
  for (let i = 0; i < 20; i++) {
    const graphics = fixed + dots * speed.scale ** 2;
    speed.judge(Math.max(graphics, 16.7), graphics);
    scales.push(speed.scale);
  }
  return scales;
};

test('lowers the picture until frames are on time, stays there, and comes back', () => {
  const speed = new SteadySpeed();
  const slow = settle(speed, 6, 15);
  expect(6 + 15 * speed.scale ** 2).toBeLessThan(17.6);
  expect(new Set(slow.slice(-10)).size).toBe(1);
  settle(speed, 2, 5);
  expect(speed.scale).toBe(1);
});

test('leaves the picture alone when something else is slow, and never goes below the least', () => {
  const speed = new SteadySpeed(0.7);
  speed.judge(30, 5);
  expect(speed.scale).toBe(1);
  settle(speed, 40, 40);
  expect(speed.scale).toBe(0.7);
});
