/**
 * Volume of a sound at a distance, 0 to 1. Falls off as in real life, but reaches
 * silence at `silentBeyond`, so coming and going is easy to hear.
 */
export function distanceGain(distance: number, fullVolumeWithin: number, silentBeyond: number): number {
  if (distance >= silentBeyond) return 0;
  if (distance <= fullVolumeWithin) return 1;
  const fade = (silentBeyond - distance) / (silentBeyond - fullVolumeWithin);
  return (fullVolumeWithin / distance) * fade;
}
