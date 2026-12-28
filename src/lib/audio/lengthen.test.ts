import { expect, it } from 'vitest';
import { lengthen } from './lengthen';

it('makes a longer sound that is as loud throughout', () => {
  const rate = 8000;
  const short = Float32Array.from({ length: rate / 2 }, () => Math.random() * 2 - 1);
  const long = lengthen(short, rate, 5);
  expect(long.length).toBe(rate * 5);
  const level = (sound: Float32Array) => Math.sqrt(sound.reduce((sum, value) => sum + value ** 2, 0) / sound.length);
  for (let second = 0; second < 5; second += 0.5) {
    expect(level(long.slice(second * rate, (second + 0.5) * rate)) / level(short)).toBeGreaterThan(0.85);
    expect(level(long.slice(second * rate, (second + 0.5) * rate)) / level(short)).toBeLessThan(1.15);
  }
});
