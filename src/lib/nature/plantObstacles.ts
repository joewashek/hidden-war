import { Matrix4, Quaternion, Vector3 } from 'three';
import type { Ground } from '../player/CharacterMotor';
import type { RoundObstacle } from '../player/roundObstacles';
import type { Spot } from './Planting';
import type { PlantModel } from './plantModels';

/** How one kind of plant or rock gets in the way. Heights are what shows above the ground, in metres. */
export interface PlantRule {
  /** Slows people down from this height. */
  slowsFrom?: number;
  /** Stops people from this height. */
  solidFrom?: number;
  /** What is solid: the trunk or trunks, the middle of a bush, or all of it, such as a rock. */
  solid?: 'trunk' | 'core' | 'body';
  /** For things with branches sticking out: the width of what is solid, and the height that has to be jumped, before sizing. */
  width?: number;
  top?: number;
}

const KNEE = 0.5; // metres above the ground at which things are measured
const CORE = 0.45; // share of a bush that is solid
const CROWN = 0.7; // share of a plant's reach that slows people down
const PASS = 0.3; // half a person's width, which can't fit through smaller gaps
const UP = new Vector3(0, 1, 0);

/** Where the solid parts of a model cross a level plane, as x and z in turn. */
function slice(plant: PlantModel, height: number): number[] {
  const found: number[] = [];
  for (const { geometry, cutOut } of plant.parts) {
    if (cutOut) continue;
    const { position } = geometry.attributes;
    const index = geometry.index!;
    for (let i = 0; i < index.count; i++) {
      const a = index.getX(i);
      const b = index.getX(i % 3 === 2 ? i - 2 : i + 1);
      const from = position!.getY(a) - height;
      const to = position!.getY(b) - height;
      if (from < 0 === to < 0) continue;
      const t = from / (from - to);
      found.push(position!.getX(a) + (position!.getX(b) - position!.getX(a)) * t, position!.getZ(a) + (position!.getZ(b) - position!.getZ(a)) * t);
    }
  }
  return found;
}

/** Circles, as [x, z, radius], that cover a slice: one for a trunk, or a row of them along something long. */
function cover(points: readonly number[], whole: boolean, width?: number): [number, number, number][] {
  if (points.length === 0) return [];
  const xs = points.filter((_, i) => i % 2 === 0);
  const zs = points.filter((_, i) => i % 2 === 1);
  const [minX, maxX, minZ, maxZ] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const x = (minX + maxX) / 2;
  const z = (minZ + maxZ) / 2;
  if (!whole) return [[x, z, Math.max(...xs.map((px, i) => Math.hypot(px - x, zs[i]! - z)))]];
  const alongX = maxX - minX > maxZ - minZ;
  const long = Math.max(maxX - minX, maxZ - minZ);
  const radius = (width ?? Math.min(maxX - minX, maxZ - minZ)) / 2;
  const free = Math.max(long - radius * 2, 0);
  const count = Math.ceil(free / (radius + PASS)) + 1;
  return Array.from({ length: count }, (_, i) => {
    const along = count === 1 ? 0 : (i / (count - 1) - 0.5) * free;
    return alongX ? [x + along, width ? 0 : z, radius] : [width ? 0 : x, z + along, radius];
  });
}

/** Works out what gets in the way of people. `ruleFor` gives the rule for a model's name, or nothing if it never does. */
export function plantObstacles(
  spots: readonly Spot[], models: ReadonlyMap<string, PlantModel>, ground: Ground, ruleFor: (name: string) => PlantRule | undefined, slowsTo: number,
): RoundObstacle[] {
  const obstacles: RoundObstacle[] = [];
  const known = new Map<string, [number, number, number][]>();
  const matrix = new Matrix4();
  const turn = new Quaternion();
  const point = new Vector3();
  for (const spot of spots) {
    const rule = ruleFor(spot.name);
    const plant = models.get(spot.name);
    if (!rule || !plant) continue;
    const { x, y, z, size = 1 } = spot;
    const bottom = ground.heightAt(x, z);
    const top = y + plant.height * size;
    const shows = top - bottom;
    if (shows >= (rule.solidFrom ?? Infinity)) {
      if (rule.solid === 'core') {
        obstacles.push({ x, z, radius: plant.radius * size * CORE, bottom, top });
        continue;
      }
      // Measured at knee height above the ground, lower on low things
      const level = Math.round(((bottom - y + Math.min(KNEE, shows * 0.4)) / size) * 10) / 10;
      const height = rule.top === undefined ? level : rule.top / 2;
      const key = `${spot.name} ${height}`;
      if (!known.has(key)) known.set(key, cover(slice(plant, height), rule.solid === 'body', rule.width));
      turn.setFromAxisAngle(UP, spot.turn ?? 0);
      if (spot.up) turn.premultiply(new Quaternion().setFromUnitVectors(UP, spot.up));
      matrix.compose(new Vector3(x, y, z), turn, new Vector3(size, size, size));
      for (const [cx, cz, radius] of known.get(key)!) {
        const over = point.set(cx, rule.top ?? 0, cz).applyMatrix4(matrix).y;
        point.set(cx, height, cz).applyMatrix4(matrix);
        obstacles.push({ x: point.x, z: point.z, radius: radius * size, bottom: ground.heightAt(point.x, point.z), top: rule.top === undefined ? top : over });
      }
    } else if (shows >= (rule.slowsFrom ?? Infinity)) {
      obstacles.push({ x, z, radius: plant.radius * size * CROWN, bottom, top, slowsTo });
    }
  }
  return obstacles;
}
