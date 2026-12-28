import { paintTexture, tileFbm, tileNoise } from './proceduralTexture';

/** Height, 0 to 1, of flat faces broken off at different angles. Repeats over 0 to 1. */
function broken(u: number, v: number, across: number, up: number, seed: number): number {
  const x = u * across;
  const y = v * up;
  let highest = 0;
  for (let row = Math.floor(y) - 1; row <= Math.floor(y) + 1; row++) {
    for (let column = Math.floor(x) - 1; column <= Math.floor(x) + 1; column++) {
      const c = ((column % across) + across) % across;
      const r = ((row % up) + up) % up;
      const roll = (k: number) => {
        const value = Math.sin(c * 127.1 + r * 311.7 + seed * 74.7 + k * 53.3) * 43758.5453;
        return value - Math.floor(value);
      };
      // A lump cut off by a sloping plane. Where two meet there is an edge, not a groove.
      const dx = x - column - roll(1);
      const dy = y - row - roll(2);
      const height = 0.55 + roll(3) * 0.45 + dx * (roll(4) - 0.5) * 0.7 + dy * (roll(5) - 0.7) * 0.7 - Math.max(Math.abs(dx), Math.abs(dy)) * 0.55;
      if (height > highest) highest = height;
    }
  }
  return highest;
}

const ramp = (low: number, high: number, x: number) => {
  const t = Math.min(Math.max((x - low) / (high - low), 0), 1);
  return t * t * (3 - 2 * t);
};

/** Bare grey rock, broken into faces. Its alpha is its height, for light and snow. A stand-in for a photo. */
export const rock = () => paintTexture(512, (u, v) => {
  const bend = (tileFbm(u, v, 5, 3, 41) - 0.5) * 0.10;
  const large = broken(u + bend, v + bend * 0.6, 4, 6, 1);
  const small = broken(u - bend, v + bend, 11, 17, 2);
  const grain = tileFbm(u, v, 40, 4, 42);
  const height = large * 0.46 + small * 0.38 + grain * 0.16;
  const layers = tileNoise(u, v + bend * 0.5, 3, 40, 48);
  const tone = (0.18 + height * 0.75 + grain * 0.34 + (layers - 0.5) * 0.10);
  const lichen = ramp(0.56, 0.68, tileFbm(u, v, 9, 4, 44)) * 0.3;
  const rust = ramp(0.60, 0.74, tileFbm(u, v, 6, 3, 45)) * 0.25;
  return [
    (0.45 + lichen * 0.06 + rust * 0.09) * tone, (0.445 + lichen * 0.08 + rust * 0.03) * tone, (0.45 - lichen * 0.03 - rust * 0.05) * tone, height,
  ];
});
