import { BoxGeometry, DataTexture, Group, Mesh, MeshStandardMaterial } from 'three';
import { expect, test } from 'vitest';
import { modelStats } from './modelStats';

test('counts triangles and draws of every mesh, and shared textures once', () => {
  const map = new DataTexture(new Uint8Array(4 * 2 * 4), 4, 2);
  const root = new Group();
  root.add(
    new Mesh(new BoxGeometry(), new MeshStandardMaterial({ map })),
    new Mesh(new BoxGeometry().toNonIndexed(), new MeshStandardMaterial({ map })),
  );

  expect(modelStats(root)).toEqual({ triangles: 24, draws: 2, textures: ['4 x 2'] });
});
