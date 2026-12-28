import type { Vector3 } from 'three';
import { distanceGain } from './distanceGain';

export interface SoundingPoint {
  x: number;
  y: number;
  z: number;
  /** How much of the sound comes from here, 0 to 1. */
  share: number;
}

/**
 * Volume of something long, such as a river, that sounds along evenly spaced points. About 1 right beside a stretch
 * at full share. Puts the place it seems to come from into `from`, which is left alone when there is nothing to hear.
 */
export function lineLoudness(
  points: readonly SoundingPoint[], spacing: number, listener: Vector3, fullVolumeWithin: number, silentBeyond: number, from: Vector3,
): number {
  let energy = 0;
  let [x, y, z] = [0, 0, 0];
  for (const point of points) {
    if (point.share === 0 || Math.abs(point.x - listener.x) > silentBeyond || Math.abs(point.z - listener.z) > silentBeyond) continue;
    const distance = Math.hypot(point.x - listener.x, point.y - listener.y, point.z - listener.z);
    // Unrelated noises add up by energy, not by volume
    const part = (distanceGain(distance, fullVolumeWithin, silentBeyond) * point.share) ** 2;
    energy += part;
    x += point.x * part;
    y += point.y * part;
    z += point.z * part;
  }
  if (energy === 0) return 0;
  from.set(x / energy, y / energy, z / energy);
  // What an endless line at full share would add up to, for someone standing on it
  const most = Math.max((4 * fullVolumeWithin) / spacing, 1);
  return Math.min(Math.sqrt(energy / most), 1);
}
