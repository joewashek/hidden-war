import { Vector3 } from 'three';
import { expect, it } from 'vitest';
import { loadTestGltf } from '../../game/loadTestGltf';
import { plantsIn } from './plantModels';
import { plantSurfaces } from './plantSurfaces';

it('keeps the eyes out of a rock that is turned, tilted and sized, from every side', async () => {
  const models = new Map(plantsIn((await loadTestGltf('rocks')).scene).map((plant) => [plant.name, plant]));
  for (const name of ['rock-3', 'rock-4', 'cliff-1', 'cliff-2']) {
    const spot = { name, x: 20, y: 3, z: -7, turn: 1, size: 1.2, up: new Vector3(0.3, 1, 0).normalize() };
    const clear = plantSurfaces([spot], models, () => true);
    for (let i = 0; i < 24; i++) {
      const way = new Vector3(Math.cos((i * Math.PI) / 12), 0, Math.sin((i * Math.PI) / 12));
      const eye = new Vector3(spot.x, spot.y + 1, spot.z).addScaledVector(way, 0.3);
      clear(eye, 0.2);
      // Once out, nothing is left to do
      const again = eye.clone();
      clear(again, 0.19);
      expect(again.distanceTo(eye), `${name} ${i}`).toBeLessThan(0.02);
      expect(new Vector3().subVectors(eye, new Vector3(spot.x, eye.y, spot.z)).dot(way), `${name} ${i}`).toBeGreaterThan(0.4);
    }
    const far = new Vector3(40, 4, -7);
    clear(far, 0.2);
    expect(far.toArray()).toEqual([40, 4, -7]);
  }
});
