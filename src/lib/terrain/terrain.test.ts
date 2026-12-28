import { DoubleSide, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { ChunkedTerrain } from './ChunkedTerrain';
import { HeightField } from './HeightField';

const size = 21;
const samples = Array.from({ length: size * size }, (_, i) =>
  Math.round(20 * Math.sin((i % size) * 0.7) + 15 * Math.cos(Math.floor(i / size) * 0.9)));
const field = new HeightField({ samples, size, spacing: 2, minHeight: 100, heightScale: 0.5 });
const terrain = (stride = 1) => new ChunkedTerrain(field, {
  material: new MeshBasicMaterial({ side: DoubleSide }), chunkCells: 10, levels: [{ stride, distance: Infinity }],
});

test('puts the first sample in the north-west corner and applies the scale', () => {
  expect(field.heightAt(-20, -20)).toBeCloseTo(100 + samples[0]! * 0.5);
  expect(field.heightAt(20, -20)).toBeCloseTo(100 + samples[size - 1]! * 0.5);
  expect(field.heightAt(-999, -999)).toBeCloseTo(field.heightAt(-20, -20));
});

test('rejects the wrong number of samples', () => {
  expect(() => new HeightField({ samples: [1, 2], size: 2, spacing: 1 })).toThrow();
});

test('heightAt matches the rendered surface, which faces up', () => {
  const mesh = terrain();
  const down = new Vector3(0, -1, 0);
  for (let i = 0; i < 60; i++) {
    const x = ((i * 7.31) % 39) - 19.5;
    const z = ((i * 11.77) % 39) - 19.5;
    const hit = new Raycaster(new Vector3(x, 500, z), down).intersectObject(mesh)[0]!;
    expect(hit.point.y).toBeCloseTo(field.heightAt(x, z), 3);
    expect(hit.face!.normal.y).toBeGreaterThan(0);
  }
});

test('skirts face outwards', () => {
  const mesh = terrain(5);
  for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    const edge = new Vector3(x * 20 + z * 3, 0, z * 20 + x * 3);
    edge.y = field.heightAt(edge.x, edge.z) - 8;
    const origin = edge.clone().add(new Vector3(x * 50, 0, z * 50));
    const hit = new Raycaster(origin, new Vector3(-x, 0, -z)).intersectObject(mesh)[0]!;
    expect(hit.point.distanceTo(edge)).toBeLessThan(0.01);
    expect(hit.face!.normal.dot(new Vector3(x, 0, z))).toBeCloseTo(1);
  }
});

test('adds detail near the viewer and drops it when far away', () => {
  const mesh = new ChunkedTerrain(field, {
    material: new MeshBasicMaterial(), chunkCells: 10,
    levels: [{ stride: 1, distance: 5 }, { stride: 5, distance: Infinity }],
  });
  const triangles = () => mesh.children.map((c) => (c as typeof mesh.children[0] & {
    geometry: { index: { count: number } };
  }).geometry.index.count / 3);
  expect(triangles()).toEqual([24, 24, 24, 24].map(() => (4 + 8) * 2));
  mesh.update(new Vector3(-19, field.heightAt(-19, -19), -19), Infinity);
  expect(triangles()).toEqual([(100 + 40) * 2, 24, 24, 24]);
  mesh.update(new Vector3(5000, 0, 0), Infinity);
  expect(triangles()).toEqual([24, 24, 24, 24]);
});
