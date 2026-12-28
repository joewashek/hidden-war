import { Vector3, type DirectionalLight } from 'three';

const UP = new Vector3(0, 1, 0);

/**
 * Keeps the shadows of the sun around a moving viewer without their edges crawling: it only moves by whole dots of the
 * shadow picture. `towards` points to the sun; its length is how far away the light stands.
 */
export function steadySun(sun: DirectionalLight, towards: Vector3, viewer: Vector3): void {
  const { left, right, top, bottom } = sun.shadow.camera;
  const back = towards.clone().normalize();
  const side = UP.clone().cross(back).normalize();
  const above = back.clone().cross(side);
  const snap = (axis: Vector3, dot: number) => Math.round(viewer.dot(axis) / dot) * dot;
  sun.target.position.set(0, 0, 0)
    .addScaledVector(side, snap(side, (right - left) / sun.shadow.mapSize.x))
    .addScaledVector(above, snap(above, (top - bottom) / sun.shadow.mapSize.y))
    .addScaledVector(back, viewer.dot(back));
  sun.position.copy(sun.target.position).add(towards);
}
