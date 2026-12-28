import { BoxGeometry, type BufferGeometry } from 'three';

type Span = readonly [from: number, to: number];

/**
 * A block between two values on each axis. Its texture coordinates are its place in metres, so that a picture runs on
 * from one block to the next.
 */
export function block(x: Span, y: Span, z: Span): BufferGeometry {
  const geometry = new BoxGeometry(x[1] - x[0], y[1] - y[0], z[1] - z[0]).translate((x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2);
  const { position, normal, uv } = geometry.attributes as Record<'position' | 'normal' | 'uv', BufferGeometry['attributes'][string]>;
  for (let i = 0; i < position.count; i++) {
    const sideways = Math.abs(normal.getX(i)) > 0.5;
    const flat = Math.abs(normal.getY(i)) > 0.5;
    uv.setXY(i, sideways ? position.getZ(i) : position.getX(i), flat ? position.getZ(i) : position.getY(i));
  }
  return geometry;
}
