import { Matrix4, Quaternion, Vector3 } from 'three';
import { keepOutside, type ViewClearer } from '../player/keepOutside';
import type { Spot } from './Planting';
import type { PlantModel } from './plantModels';

const CELL = 8; // metres
const UP = new Vector3(0, 1, 0);
const key = (column: number, row: number) => (column + 32768) * 65536 + row + 32768;

/** Keeps the eyes out of things as they are drawn, bulges and all, but not out of twigs. `isSolid` tells by name which. */
export function plantSurfaces(spots: readonly Spot[], models: ReadonlyMap<string, PlantModel>, isSolid: (name: string) => boolean): ViewClearer {
  const cells = new Map<number, { spot: Spot; plant: PlantModel; reach: number }[]>();
  for (const spot of spots) {
    const plant = isSolid(spot.name) ? models.get(spot.name) : undefined;
    if (!plant) continue;
    const reach = (spot.up ? Math.hypot(plant.radius, plant.height) : plant.radius) * (spot.size ?? 1);
    const [left, right, back, front] = [spot.x - reach, spot.x + reach, spot.z - reach, spot.z + reach].map((edge) => Math.floor(edge / CELL)) as [number, number, number, number];
    for (let column = left; column <= right; column++) {
      for (let row = back; row <= front; row++) {
        const cell = cells.get(key(column, row));
        if (cell) cell.push({ spot, plant, reach });
        else cells.set(key(column, row), [{ spot, plant, reach }]);
      }
    }
  }
  const matrix = new Matrix4();
  const turn = new Quaternion();
  const tilt = new Quaternion();
  const scale = new Vector3();
  const place = new Vector3();
  const local = new Vector3();
  const out = new Vector3();
  return (eye, clear) => {
    for (const { spot, plant, reach } of cells.get(key(Math.floor(eye.x / CELL), Math.floor(eye.z / CELL))) ?? []) {
      if (Math.hypot(eye.x - spot.x, eye.z - spot.z) > reach + clear) continue;
      place.set(spot.x, spot.y, spot.z);
      const { size = 1 } = spot;
      turn.setFromAxisAngle(UP, spot.turn ?? 0);
      if (spot.up) turn.premultiply(tilt.setFromUnitVectors(UP, spot.up));
      matrix.compose(place, turn, scale.setScalar(size));
      out.set(eye.x - spot.x, 0, eye.z - spot.z);
      if (out.lengthSq() < 1e-6) out.x = 1;
      out.normalize().applyQuaternion(turn.invert());
      local.copy(eye).applyMatrix4(matrix.clone().invert());
      for (const { geometry, cutOut } of plant.parts) {
        if (cutOut || geometry.boundingBox!.distanceToPoint(local) > clear / size) continue;
        keepOutside(local, out, clear / size, geometry, geometry.index!.array);
      }
      eye.copy(local.applyMatrix4(matrix));
    }
  };
}
