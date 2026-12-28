export interface Area { minX: number; maxX: number; minZ: number; maxZ: number }

/** Random numbers from 0 to 1 that come out the same for the same seed. */
export function seeded(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Calls `place` for spots spread unevenly over an area, about `spacing` metres apart. The same seed gives the same spots. */
export function scatter(area: Area, spacing: number, seed: number, place: (x: number, z: number, random: () => number) => void): void {
  const random = seeded(seed);
  for (let z = area.minZ; z < area.maxZ; z += spacing) {
    for (let x = area.minX; x < area.maxX; x += spacing) place(x + random() * spacing, z + random() * spacing, random);
  }
}
