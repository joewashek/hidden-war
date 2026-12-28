import type { Vector3 } from 'three';

/** An upright box seen from above, in metres. */
export interface BoxObstacle {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Top of the box, for line of sight. Walking ignores it. Default: endless. */
  maxY?: number;
  /** Blocks walking but not sight, such as a wire fence. */
  seeThrough?: boolean;
}

/** Pushes a position out of the obstacles, keeping `radius` metres clear. */
export type ObstacleResolver = (position: Vector3, radius: number) => void;

/** Walls and crates the player can't walk through, whatever their height. */
export function boxObstacles(boxes: readonly BoxObstacle[]): ObstacleResolver {
  return (position, radius) => {
    for (const { minX, maxX, minZ, maxZ } of boxes) {
      const nearestX = Math.min(Math.max(position.x, minX), maxX);
      const nearestZ = Math.min(Math.max(position.z, minZ), maxZ);
      const dx = position.x - nearestX;
      const dz = position.z - nearestZ;
      const distance = Math.hypot(dx, dz);
      if (distance >= radius) continue;
      if (distance > 0) {
        position.x = nearestX + (dx / distance) * radius;
        position.z = nearestZ + (dz / distance) * radius;
        continue;
      }
      // Inside the box: leave by the nearest side.
      const exits = [position.x - minX, maxX - position.x, position.z - minZ, maxZ - position.z];
      const side = exits.indexOf(Math.min(...exits));
      if (side === 0) position.x = minX - radius;
      else if (side === 1) position.x = maxX + radius;
      else if (side === 2) position.z = minZ - radius;
      else position.z = maxZ + radius;
    }
  };
}
