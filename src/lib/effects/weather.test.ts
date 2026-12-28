import { Vector3 } from 'three';
import { expect, test } from 'vitest';
import { BlowingSnow } from './BlowingSnow';
import { Wind } from './Wind';

test('the wind gusts and lulls, keeps its general direction and stays level', () => {
  const wind = new Wind({ speed: 5, direction: new Vector3(0, 3, 2) });
  const gusts: number[] = [];
  for (let i = 0; i < 60 * 120; i++) {
    wind.update(1 / 60);
    gusts.push(wind.gust);
    expect(wind.velocity.y).toBe(0);
    expect(wind.velocity.z).toBeGreaterThan(0);
    expect(wind.velocity.length()).toBeLessThanOrEqual(10.001);
  }
  expect(Math.min(...gusts)).toBeLessThan(0.1);
  expect(Math.max(...gusts)).toBeGreaterThan(0.9);
});

test('blown snow keeps to the ground around the viewer, and off steep rock', () => {
  const ground = { heightAt: (x: number) => (x > 0 ? x * 3 : x * 0.1) };
  const snow = new BlowingSnow({ ground, count: 50, reach: 20 });
  const viewer = new Vector3(100, 0, 0);
  for (let i = 0; i < 300; i++) {
    viewer.x -= 0.4;
    snow.update(1 / 60, viewer, new Vector3(6, 0, 2), 1);
  }
  const places = snow.geometry.getAttribute('place');
  const fades = snow.geometry.getAttribute('fade');
  let seen = 0;
  for (let i = 0; i < 50; i++) {
    expect(Math.hypot(places.getX(i) - viewer.x, places.getZ(i) - viewer.z)).toBeLessThanOrEqual(20.5);
    expect(places.getY(i)).toBeCloseTo(ground.heightAt(places.getX(i)), 3);
    if (fades.getX(i) > 0) seen++;
  }
  expect(seen).toBeGreaterThan(20);
  snow.dispose();
});
