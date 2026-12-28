import type { Vector3 } from 'three';
import type { BoxObstacle } from '../player/boxObstacles';
import type { Ground } from '../player/CharacterMotor';

/** True if something solid lies between two points. */
export type SightBlocker = (from: Vector3, to: Vector3) => boolean;

function crossesBox(from: Vector3, to: Vector3, box: BoxObstacle): boolean {
  let enter = 0;
  let leave = 1;
  const slabs = [
    [from.x, to.x, box.minX, box.maxX],
    [from.y, to.y, -Infinity, box.maxY ?? Infinity],
    [from.z, to.z, box.minZ, box.maxZ],
  ] as const;
  for (const [start, end, min, max] of slabs) {
    const length = end - start;
    if (Math.abs(length) < 1e-9) {
      if (start < min || start > max) return false;
      continue;
    }
    const a = (min - start) / length;
    const b = (max - start) / length;
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
    if (enter > leave) return false;
  }
  return true;
}

/** Sight is blocked by boxes, and by the ground if given. */
export function sightBlocker(boxes: readonly BoxObstacle[], ground?: Ground): SightBlocker {
  const solid = boxes.filter((box) => !box.seeThrough);
  return (from, to) => {
    if (solid.some((box) => crossesBox(from, to, box))) return true;
    if (!ground) return false;
    const steps = Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 0.5);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const y = from.y + (to.y - from.y) * t;
      if (y < ground.heightAt(from.x + (to.x - from.x) * t, from.z + (to.z - from.z) * t)) return true;
    }
    return false;
  };
}
