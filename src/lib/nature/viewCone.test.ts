import { Frustum, Matrix4, PerspectiveCamera, Sphere, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { ViewCone } from './viewCone';

test('never leaves out what the camera sees, even after turning a little, and leaves out most of the rest', () => {
  const camera = new PerspectiveCamera(60, 16 / 9, 0.1, 1000);
  camera.position.set(3, 2, -5);
  camera.lookAt(20, 0, 14);
  camera.updateMatrixWorld();
  const cone = new ViewCone();
  cone.set(camera, 0.2);
  camera.rotateY(0.12);
  camera.updateMatrixWorld();
  const frustum = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  let kept = 0;
  let seed = 1;
  const dice = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 150;
  for (let i = 0; i < 3000; i++) {
    const at = new Vector3(dice(), dice() / 10, dice());
    const inside = cone.touches(at.x, at.y, at.z, 2);
    if (frustum.intersectsSphere(new Sphere(at, 2))) expect(inside).toBe(true);
    if (inside) kept++;
  }
  expect(kept / 3000).toBeLessThan(0.5);
});
