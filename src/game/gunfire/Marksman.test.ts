import { Vector3 } from 'three';
import { expect, test } from 'vitest';
import { GUARD_AIM, Marksman } from './Marksman';

const DT = 1 / 60;
const still = { speed: 0, light: 1 };
/** Seconds of steady aim until he fires. */
function wait(marksman: Marksman): number {
  let time = 0;
  while (time < 10 && !marksman.update(DT, true)) time += DT;
  return time;
}

test('he takes his time over the first shot, and must start again when he loses his aim', () => {
  const marksman = new Marksman();
  marksman.update(1, true);
  marksman.update(DT, false);
  expect(wait(marksman)).toBeCloseTo(GUARD_AIM.aimFirst, 1);
  marksman.fired();
  expect(wait(marksman)).toBeCloseTo(GUARD_AIM.aimNext, 1);
});

test('he has five rounds', () => {
  const marksman = new Marksman();
  for (let i = 0; i < 5; i++) {
    expect(wait(marksman)).toBeLessThan(10);
    marksman.fired();
  }
  expect(wait(marksman)).toBeGreaterThanOrEqual(10);
  marksman.reload();
  expect(wait(marksman)).toBeLessThan(10);
});

test('the first shot is the worst, and running and darkness make the player harder to hit', () => {
  const marksman = new Marksman();
  const first = marksman.spread(still);
  marksman.fired();
  const second = marksman.spread(still);
  expect(second).toBeLessThan(first);
  expect(marksman.spread({ speed: 5, light: 1 })).toBeGreaterThan(second);
  expect(marksman.spread({ speed: 0, light: 0 })).toBeGreaterThan(second);
});

test('his bullets stay within the cone', () => {
  const marksman = new Marksman();
  const [from, at] = [new Vector3(1, 1.6, 2), new Vector3(9, 1, -14)];
  for (let i = 0; i < 200; i++) {
    const off = marksman.aim(from, at, still).angleTo(at.clone().sub(from));
    expect(off).toBeLessThanOrEqual((marksman.spread(still) * Math.PI) / 180 + 1e-6);
  }
});
