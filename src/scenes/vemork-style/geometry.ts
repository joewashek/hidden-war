import {
  BoxGeometry, CylinderGeometry, Quaternion, Vector3, type BufferGeometry,
} from 'three';

/** Box centred on (x, y, z) with texture coordinates in metres. */
export function box(w: number, h: number, d: number, x: number, y: number, z: number): BufferGeometry {
  const geometry = new BoxGeometry(w, h, d);
  const uv = geometry.getAttribute('uv');
  // Four corners per face, in the order +x, -x, +y, -y, +z, -z.
  const faces = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]] as const;
  // Shifted by position, so neighbouring pieces don't repeat the same patch.
  for (let i = 0; i < uv.count; i++) {
    const [su, sv] = faces[Math.floor(i / 4)]!;
    uv.setXY(i, uv.getX(i) * su + x + z, uv.getY(i) * sv + y - h / 2);
  }
  return geometry.translate(x, y, z);
}

const UP = new Vector3(0, 1, 0);

/** Tapered cylinder from one point to another. */
export function limb(
  from: readonly [number, number, number], to: readonly [number, number, number],
  radiusFrom: number, radiusTo: number, sides = 8,
): BufferGeometry {
  const a = new Vector3(...from);
  const b = new Vector3(...to);
  const direction = b.clone().sub(a);
  const geometry = new CylinderGeometry(radiusTo, radiusFrom, direction.length(), sides, 1);
  return geometry
    .applyQuaternion(new Quaternion().setFromUnitVectors(UP, direction.normalize()))
    .translate(...a.add(b).divideScalar(2).toArray());
}
