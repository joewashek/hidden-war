import { InstancedMesh, Matrix4, Raycaster, Ray, Box3, Vector3, type Intersection, type Object3D } from 'three';
import type { Ground } from '@lib/player/CharacterMotor';
import type { PlayerPresence } from '@lib/stealth/PlayerPresence';
import type { RoundObstacle } from '@lib/player/roundObstacles';
import type { Shot } from '../arms/Arms';
import type { Guard } from '../Guard';
import type { Gunfire } from './Gunfire';
import type { HitSounds } from './HitSounds';
import type { Surface } from './surfaces';

const REACH = 200; // metres
const STEP = 0.25; // metres between looks at the ground
const BODY = { spare: 0.05, tall: 1.8 };
const PLAYER = { halfWidth: 0.23, aboveHighest: 0.1 };

export interface BulletsOptions {
  gunfire: Gunfire;
  /** What bullets hit, with what it is made of. Copies drawn together count too. */
  solid: ReadonlyMap<Object3D, Surface>;
  men?: readonly Guard[];
  /** Whom the guards shoot at. */
  player?: PlayerPresence;
  /** Trees and posts, as wood. Those that people can walk through are left out. */
  trunks?: readonly RoundObstacle[];
  ground?: Ground;
  /** What the ground is made of at a place. Snow if left out. */
  groundIs?: (x: number, z: number) => Surface;
  /** Without these, hits are silent. */
  sounds?: HitSounds;
}

export interface BulletHit {
  what: Surface | 'man';
  point: Vector3;
  distance: number;
  man?: Guard;
  /** It hit the player. */
  player?: boolean;
}

/** Where bullets go: whatever stands first in their way is marked, and a man falls. The same for every weapon. */
export class Bullets {
  private readonly ray = new Raycaster();
  private readonly solid: Object3D[];
  private readonly trunks: readonly RoundObstacle[];

  constructor(private readonly options: BulletsOptions) {
    this.solid = [...options.solid.keys()];
    this.trunks = (options.trunks ?? []).filter(({ slowsTo }) => slowsTo === undefined);
  }

  /** Returns what it hit, if anything. `by` is the guard who fired; his bullets hit the player, and never his comrades. */
  fire({ from, direction, muzzle, weapon }: Shot, by?: Guard): BulletHit | undefined {
    const { gunfire, sounds, player, solid, men = [], groundIs = () => 'snow' } = this.options;
    gunfire.shoot(muzzle, direction, weapon.look);
    this.ray.set(from, direction);
    this.ray.far = REACH;
    const hit = this.ray.intersectObjects(this.solid, false)[0];
    let distance = hit?.distance ?? Infinity;
    let what: Surface = hit ? solid.get(hit.object)! : 'snow';
    const normal = hit ? outOf(hit) : new Vector3();
    const { ray } = this.ray;
    for (const trunk of this.trunks) {
      const reach = reachesTrunk(ray, trunk);
      if (reach >= distance) continue;
      distance = reach;
      what = 'wood';
      normal.set(from.x + direction.x * reach - trunk.x, 0, from.z + direction.z * reach - trunk.z).normalize();
    }
    const ground = this.reachesGround(ray, Math.min(distance, REACH));
    if (ground < distance) {
      distance = ground;
      normal.set(0, 1, 0);
      what = groundIs(from.x + direction.x * ground, from.z + direction.z * ground);
    }
    const body = new Box3();
    const at = new Vector3();
    let struck: Guard | undefined;
    for (const man of by ? [] : men) {
      if (man.down) continue;
      const { minX, maxX, minZ, maxZ } = man.space;
      const feet = man.soldier.position.y;
      body.min.set(minX - BODY.spare, feet, minZ - BODY.spare);
      body.max.set(maxX + BODY.spare, feet + BODY.tall, maxZ + BODY.spare);
      if (!ray.intersectBox(body, at) || at.distanceTo(from) >= distance) continue;
      distance = at.distanceTo(from);
      struck = man;
    }
    let playerHit = false;
    if (by && player && player.body.length > 0) {
      const { x, y, z } = player.position;
      const top = Math.max(...player.body.map((part) => part.y)) + PLAYER.aboveHighest;
      body.min.set(x - PLAYER.halfWidth, y, z - PLAYER.halfWidth);
      body.max.set(x + PLAYER.halfWidth, top, z + PLAYER.halfWidth);
      playerHit = ray.intersectBox(body, at) !== null && at.distanceTo(from) < distance;
      if (playerHit) distance = at.distanceTo(from);
    }
    if (distance > REACH) return undefined;
    const point = from.clone().addScaledVector(direction, distance);
    const heardFrom = by && player ? point.distanceTo(player.position) : distance;
    if (playerHit) {
      sounds?.play('man', point, 0);
      return { what: 'man', player: true, point, distance };
    }
    if (struck) {
      struck.shot(direction);
      sounds?.play('man', point, distance);
      return { what: 'man', man: struck, point, distance };
    }
    gunfire.hit(what, point, normal, direction);
    sounds?.play(what, point, heardFrom);
    return { what, point, distance };
  }

  private reachesGround({ origin, direction }: Ray, most: number): number {
    const { ground } = this.options;
    if (!ground) return Infinity;
    const above = (far: number) => origin.y + direction.y * far - ground.heightAt(origin.x + direction.x * far, origin.z + direction.z * far);
    for (let far = STEP; far < most + STEP; far += STEP) {
      const now = above(far);
      if (now > 0) continue;
      const before = above(far - STEP);
      return far - STEP + (STEP * before) / Math.max(before - now, 1e-6);
    }
    return Infinity;
  }
}

function outOf(hit: Intersection): Vector3 {
  const normal = hit.face!.normal.clone();
  if (hit.object instanceof InstancedMesh && hit.instanceId !== undefined) {
    const placed = new Matrix4();
    hit.object.getMatrixAt(hit.instanceId, placed);
    normal.transformDirection(placed);
  }
  return normal.transformDirection(hit.object.matrixWorld);
}

/** Metres until a ray enters an upright cylinder, seen from outside it. */
function reachesTrunk({ origin, direction }: Ray, { x, z, radius, bottom, top }: RoundObstacle): number {
  const [dx, dz] = [origin.x - x, origin.z - z];
  const a = direction.x ** 2 + direction.z ** 2;
  const b = dx * direction.x + dz * direction.z;
  const inside = b * b - a * (dx * dx + dz * dz - radius * radius);
  if (a < 1e-9 || inside < 0) return Infinity;
  const far = (-b - Math.sqrt(inside)) / a;
  const y = origin.y + direction.y * far;
  return far > 0 && y > bottom && y < top ? far : Infinity;
}
