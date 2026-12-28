import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Texture } from 'three';
import { expect, test, vi } from 'vitest';
import { disposeObject } from './disposeObject';

test('disposes shared resources once and detaches the root', () => {
  const geometry = new BoxGeometry();
  const map = new Texture();
  const material = new MeshStandardMaterial({ map });
  const spies = [geometry, map, material].map((r) => vi.spyOn(r, 'dispose'));

  const parent = new Group();
  const root = new Group();
  root.add(new Mesh(geometry, material), new Mesh(geometry, [material]));
  parent.add(root);

  disposeObject(root);

  for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
  expect(parent.children).toHaveLength(0);
});
