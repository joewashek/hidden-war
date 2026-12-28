import type { Ground } from '@lib/player/CharacterMotor';
import type { Spot } from '@lib/nature/Planting';
import { scatter } from '@lib/nature/scatter';
import { tileFbm } from '@lib/textures/proceduralTexture';

/** Where the player comes from, on a rise in the wood. */
export const START = { x: 3, z: 47 };
const EDGE = 82; // metres from the middle to where the wood ends, in the fog

/** A snowy wood around the yard. Where each tree stands is made up. */
export function plantWood(field: Ground): Spot[] {
  const spots: Spot[] = [];
  const area = { minX: -EDGE, maxX: EDGE, minZ: -EDGE, maxZ: EDGE };
  const add = (name: string, x: number, z: number, random: () => number, size = 1, sink = 0.05) =>
    spots.push({ name, x, z, y: field.heightAt(x, z) - sink, turn: random() * Math.PI * 2, size: size * (0.8 + random() * 0.45) });
  const pick = (random: () => number, ...names: string[]) => names[Math.floor(random() * names.length)]!;
  const inYard = (x: number, z: number, spare: number) => Math.abs(x) < 15 + spare && z > -14 - spare && z < 14.5 + spare;
  scatter(area, 5.2, 11, (x, z, random) => {
    if (inYard(x, z, 1.5) || Math.hypot(x - START.x, z - START.z) < 3) return;
    const chance = random();
    const kind = random();
    if (chance > 0.35 + tileFbm((x + 100) / 200, (z + 100) / 200, 12, 3, 3)) return;
    if (kind < 0.12) add(pick(random, 'birch-1', 'birch-2'), x, z, random);
    else if (kind < 0.36) add(pick(random, 'pine-1', 'pine-2', 'pine-3'), x, z, random);
    else if (kind < 0.98) add(pick(random, 'spruce-1', 'spruce-1', 'spruce-2', 'spruce-2', 'spruce-3', 'spruce-4', 'spruce-5'), x, z, random);
    else add('snag-1', x, z, random);
  });
  scatter({ minX: -45, maxX: 45, minZ: -20, maxZ: 62 }, 4.5, 12, (x, z, random) => {
    if (inYard(x, z, 0) || Math.hypot(x - START.x, z - START.z) < 3) return;
    const chance = random();
    if (chance < 0.05) add(pick(random, 'rock-1', 'rock-2', 'rock-3'), x, z, random, 1, 0.15);
    else if (chance < 0.065) add('log-1', x, z, random);
    else if (chance < 0.085) add('stump-1', x, z, random);
    else if (chance < 0.2) add(pick(random, 'scrub-1', 'scrub-2', 'juniper-1', 'juniper-2'), x, z, random);
    else if (chance > 0.72) add(pick(random, 'heather-1', 'heather-1', 'grass-1'), x, z, random);
  });
  return spots;
}
