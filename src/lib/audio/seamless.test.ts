import { expect, test } from 'vitest';
import { seamless } from './seamless';

const RATE = 1000;
const level = (x: Float32Array) => Math.sqrt(x.reduce((sum, v) => sum + v * v, 0) / x.length);

test('the end runs straight on into the start', () => {
  const ramp = Float32Array.from({ length: 20 * RATE }, (_, i) => i);
  const loop = seamless(ramp, RATE, { blend: 4 });
  expect(loop.length).toBe(16 * RATE);
  expect(loop[0]! - loop[loop.length - 1]!).toBeCloseTo(1);
});

test('faded ends are dropped and the join is as loud as the rest', () => {
  let seed = 1;
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const length = 30 * RATE;
  const wind = Float32Array.from({ length }, (_, i) =>
    noise() * Math.min(i / (2 * RATE), (length - i) / (2 * RATE), 1));
  const loop = seamless(wind, RATE, { trimStart: 2, trimEnd: 2, blend: 4 });
  const middle = level(loop.subarray(10 * RATE, 14 * RATE));
  for (let s = 0; s < 4; s++) expect(level(loop.subarray(s * RATE, (s + 1) * RATE)) / middle).toBeCloseTo(1, 0.9);
});
