import { expect, test } from 'vitest';
import { StepCycle } from '../player/StepCycle';
import { distanceGain } from './distanceGain';
import { FootstepSound } from './footstepSound';
import { levelGain } from './levelGain';

const stepsIn = (speed: number, seconds: number) => {
  const cycle = new StepCycle();
  let steps = 0;
  for (let i = 0; i < seconds * 60; i++) if (cycle.advance(speed, 1 / 60)) steps++;
  return steps / seconds;
};

test('steps come at a believable pace, quicker when moving faster', () => {
  expect(stepsIn(0, 10)).toBe(0);
  expect(stepsIn(1.8, 10)).toBeGreaterThan(1.5);
  expect(stepsIn(4, 10)).toBeGreaterThan(stepsIn(1.8, 10));
  expect(stepsIn(7, 10)).toBeGreaterThan(stepsIn(4, 10));
  expect(stepsIn(7, 10)).toBeLessThan(3.5);
});

test('one recording still gives steps that differ, within reason', () => {
  const sound = new FootstepSound(1);
  const steps = Array.from({ length: 50 }, () => sound.next({ volume: 0.5 }));
  expect(steps.every((step) => step.recording === 0)).toBe(true);
  expect(new Set(steps.map((step) => step.rate)).size).toBe(50);
  expect(steps.every((step) => step.rate! > 0.85 && step.rate! < 1.15)).toBe(true);
  expect(steps.every((step) => step.volume! > 0.4 && step.volume! < 0.6)).toBe(true);
});

test('never repeats a recording straight away when there are several', () => {
  const sound = new FootstepSound(4);
  const order = Array.from({ length: 200 }, () => sound.next({ volume: 1 }).recording);
  expect(order.every((recording, i) => recording !== order[i - 1])).toBe(true);
  expect(new Set(order)).toEqual(new Set([0, 1, 2, 3]));
});

test('quiet and loud recordings end up equally loud, without extreme peaks', () => {
  const rate = 8000;
  const tone = (level: number) => Float32Array.from({ length: rate }, (_, i) => level * Math.sin(i * 0.3));
  expect(levelGain([tone(0.05)], rate) * 0.05).toBeCloseTo(levelGain([tone(0.8)], rate) * 0.8, 3);
  const click = new Float32Array(rate);
  click[100] = 0.5;
  expect(levelGain([click], rate) * 0.5).toBeCloseTo(1.25);
  expect(levelGain([new Float32Array(rate)], rate)).toBe(1);
});

test('sounds fade clearly with distance and end in silence', () => {
  const at = (distance: number) => distanceGain(distance, 2, 25);
  expect(at(1)).toBe(1);
  expect(at(2)).toBe(1);
  expect(at(20)).toBeLessThan(at(10) / 4);
  expect(at(10)).toBeLessThan(at(5) / 2);
  expect(at(24.9)).toBeLessThan(0.001);
  expect(at(25)).toBe(0);
});
