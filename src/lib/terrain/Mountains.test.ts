import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { HeightField } from './HeightField';
import { Mountains } from './Mountains';

const load = (name: string) => {
  const file = readFileSync(`public/assets/terrain/${name}.bin`);
  return new HeightField({ ...JSON.parse(readFileSync(`public/assets/terrain/${name}.json`, 'utf8')), samples: new Uint16Array(file.buffer, file.byteOffset, file.byteLength / 2) });
};
const near = load('vemork');
const wide = load('vemork-mountains');

test('the wide heights line up with the detailed ones', () => {
  const apart: number[] = [];
  let sum = 0;
  for (let x = -1950; x <= 1950; x += 150) for (let z = -1950; z <= 1950; z += 150) {
    const difference = near.heightAt(x, z) - wide.heightAt(x, z);
    apart.push(Math.abs(difference));
    sum += difference;
  }
  apart.sort((a, b) => a - b);
  expect(apart[apart.length >> 1]).toBeLessThan(3);
  expect(Math.abs(sum / apart.length)).toBeLessThan(0.5);
});

test('surrounds the hole, faces up and stays affordable', () => {
  const mountains = new Mountains(wide, { hole: 2000, colorAt: (_height, _normal, target) => target.set(1, 1, 1) });
  const position = mountains.geometry.getAttribute('position');
  const index = mountains.geometry.index!;
  expect(index.count / 3).toBeLessThan(320_000);
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    const [ax, az] = [position.getX(a), position.getZ(a)];
    const area = (position.getZ(b) - az) * (position.getX(c) - ax) - (position.getX(b) - ax) * (position.getZ(c) - az);
    if (area <= 0) throw new Error('A triangle faces down');
    if (Math.max(...[a, b, c].map((v) => Math.max(Math.abs(position.getX(v)), Math.abs(position.getZ(v))))) < 1900) throw new Error('The hole is covered');
  }
  mountains.dispose();
});
