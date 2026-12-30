import { Triangle, Vector3, type BufferGeometry } from 'three';

/** Moves the eyes out of whatever is drawn there, keeping `clear` metres from its surface. */
export type ViewClearer = (eye: Vector3, clear: number) => void;

/** The furthest anything is moved, in metres. */
export const DEEPEST = 4;
const TRIES = 4;

const triangle = new Triangle();
const nearest = new Vector3();
const across = new Vector3();
const edgeB = new Vector3();
const edgeC = new Vector3();
const p = new Vector3();
const q = new Vector3();

/** Distance along a ray to a triangle, negative if it is met from behind, or 0 if it is missed. */
function meets(from: Vector3, way: Vector3, { a, b, c }: Triangle): number {
  edgeB.subVectors(b, a);
  edgeC.subVectors(c, a);
  p.crossVectors(way, edgeC);
  const facing = edgeB.dot(p);
  if (Math.abs(facing) < 1e-9) return 0;
  across.subVectors(from, a);
  const u = across.dot(p) / facing;
  if (u < 0 || u > 1) return 0;
  q.crossVectors(across, edgeB);
  const v = way.dot(q) / facing;
  if (v < 0 || u + v > 1) return 0;
  const distance = edgeC.dot(q) / facing;
  return distance > 0 ? distance * Math.sign(facing) : 0;
}

/**
 * Moves a point out of a surface and keeps it `clear` away. `out` is the way out for a point that is inside, of
 * length 1. `corners` lists the triangles to look at, as three places in `position` each.
 */
export function keepOutside(point: Vector3, out: Vector3, clear: number, { attributes: { position } }: BufferGeometry, corners: ArrayLike<number>, deepest = DEEPEST): void {
  const each = (visit: () => void) => {
    for (let i = 0; i < corners.length; i += 3) {
      triangle.a.fromBufferAttribute(position!, corners[i]!);
      triangle.b.fromBufferAttribute(position!, corners[i + 1]!);
      triangle.c.fromBufferAttribute(position!, corners[i + 2]!);
      visit();
    }
  };
  // Inside, the first thing met on the way out is the back of the surface
  for (let left = deepest, tries = 0; tries < TRIES; tries++) {
    let first = 0;
    each(() => {
      const met = meets(point, out, triangle);
      if (met !== 0 && (first === 0 || Math.abs(met) < Math.abs(first))) first = met;
    });
    if (first >= 0 || -first > left) break;
    left += first;
    point.addScaledVector(out, -first + 1e-3);
  }
  for (let tries = 0; tries < TRIES; tries++) {
    let least = clear;
    each(() => {
      const { a, b, c } = triangle;
      if (Math.min(a.x, b.x, c.x) > point.x + least || Math.max(a.x, b.x, c.x) < point.x - least) return;
      if (Math.min(a.y, b.y, c.y) > point.y + least || Math.max(a.y, b.y, c.y) < point.y - least) return;
      if (Math.min(a.z, b.z, c.z) > point.z + least || Math.max(a.z, b.z, c.z) < point.z - least) return;
      triangle.closestPointToPoint(point, q);
      const away = q.distanceTo(point);
      if (away >= least || away === 0) return;
      least = away;
      nearest.copy(q);
    });
    if (least >= clear) return;
    point.sub(nearest).multiplyScalar((clear + 1e-3) / least).add(nearest);
  }
}
