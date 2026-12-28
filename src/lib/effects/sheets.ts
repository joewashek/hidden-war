import type { Texture } from 'three';
import { paintTexture, tileFbm } from '../textures/proceduralTexture';

const ramp = (low: number, high: number, x: number) => {
  const t = Math.min(Math.max((x - low) / (high - low), 0), 1);
  return t * t * (3 - 2 * t);
};

/** Paints a sheet of grid x grid pictures. `x` and `y` go from -1 to 1 in each. */
function sheet(size: number, grid: number, paint: (x: number, y: number, picture: number) => [number, number, number, number]): Texture {
  return paintTexture(size, (u, v) => {
    const [column, row] = [Math.floor(u * grid), Math.floor(v * grid)];
    return paint((u * grid - column) * 2 - 1, (v * grid - row) * 2 - 1, row * grid + column);
  });
}

/** 4 x 4 pictures of one puff of smoke that comes apart. Smoke, dust, steam and powder snow are this in other colours. */
export const smokeSheet = () => sheet(512, 4, (x, y, picture) => {
  const age = picture / 15;
  const [u, v] = [x * 0.17 + 0.5, y * 0.17 + 0.5 + age * 0.06];
  const lumps = tileFbm(u, v, 9, 4, 51);
  const fine = tileFbm(u, v, 26, 3, 52);
  const r = Math.hypot(x, y) + (lumps - 0.5) * (0.7 + age * 0.5);
  const alpha = ramp(0.85, 0.05, r) * (1 - age * 0.75 * ramp(0.42, 0.62, fine)) * ramp(1, 0.8, Math.hypot(x, y));
  const tone = 0.78 + (lumps - 0.5) * 0.45 + y * 0.08;
  return [tone, tone, tone, alpha];
});

/** 2 x 2 different muzzle flashes, seen from behind: ragged stars, white in the middle. */
export const flashSheet = () => sheet(256, 2, (x, y, picture) => {
  const torn = tileFbm(x * 0.2 + 0.5, y * 0.2 + 0.5, 16, 4, 81 + picture) - 0.5;
  const angle = Math.atan2(y, x) + picture * 1.3 + torn * 0.5;
  const r = Math.hypot(x, y) * (1 + torn * 1.1);
  const points = 5 + (picture % 2);
  const spike = Math.abs(Math.cos((angle * points) / 2)) ** 7 * (0.55 + 0.45 * Math.sin(angle * 2 + picture * 2));
  const reach = 0.36 + spike * 0.5 + 0.05 * Math.sin(angle * 11 + picture);
  const heat = Math.max(1 - r / reach, 0);
  const hot = ramp(0, 0.75, heat);
  return [Math.min(0.35 + hot * 1.2, 1) * ramp(0, 0.12, heat), hot * 0.95, hot ** 2.2 * 0.85, ramp(0, 0.2, heat) * ramp(1, 0.85, Math.hypot(x, y))];
});

/** 2 x 2 broken bits: chips and clumps, and in the upper two splinters, which are long. */
export const bitSheet = () => sheet(128, 2, (x, y, picture) => {
  const long = picture > 1;
  const angle = Math.atan2(y, long ? x * 4.5 : x);
  const edge = 0.62 + 0.16 * Math.sin(angle * 3 + picture * 2) + 0.1 * Math.sin(angle * 5 + picture);
  const r = Math.hypot(long ? x * 4.5 : x, y);
  const tone = 0.7 + 0.3 * Math.sign(x * 0.7 + y * 0.5 + 0.1);
  return [tone, tone, tone, ramp(edge, edge - 0.12, r)];
});

/** A soft bright dot, for sparks and tracers. */
export const dotSheet = () => sheet(32, 1, (x, y) => {
  const level = ramp(1, 0, Math.hypot(x, y));
  return [1, 1, 1, level * level];
});

/** 2 x 2 bullet marks, in the order of BULLET_MARKS. */
export const BULLET_MARKS = ['snow', 'concrete', 'wood', 'metal'] as const;
export const markSheet = () => sheet(256, 2, (x, y, picture) => {
  const angle = Math.atan2(y, x);
  const rough = tileFbm(x * 0.2 + 0.5, y * 0.2 + 0.5, 14, 4, 61 + picture) - 0.5;
  const plain = Math.hypot(x, y);
  const border = ramp(1, 0.85, plain);
  if (picture === 0) { // a deep hole with crumbled snow around it
    const r = plain + rough * 0.35;
    const hole = ramp(0.55, 0.12, r);
    const tone = 0.93 - hole * 0.5;
    return [tone * 0.88, tone * 0.94, tone, ramp(0.85, 0.4, r) * border];
  }
  if (picture === 1) { // a pale crater, dark in the middle
    const r = plain + rough * 0.75;
    const tone = 0.66 + rough * 0.5 - ramp(0.3, 0.1, r) * 0.55 - ramp(0.5, 0.72, r) * 0.2 + y * 0.12;
    return [tone, tone * 0.98, tone * 0.94, ramp(0.8, 0.68, r) * border];
  }
  if (picture === 2) { // a small hole, torn along the grain, which runs upwards
    const torn = Math.hypot(x * 1.9, y * 0.95) + rough * 0.8;
    const hole = ramp(0.36, 0.28, plain + rough * 0.15);
    const tone = 1 - hole * 0.95;
    return [0.62 * tone, 0.46 * tone, 0.28 * tone, Math.max(ramp(0.7, 0.55, torn), hole) * border];
  }
  // a dent with bare metal around it, scratched outwards
  const scratch = ramp(0.55, 0.9, Math.sin(angle * 17 + rough * 9) * 0.5 + 0.5) * ramp(0.95, 0.45, plain);
  const dent = ramp(0.42, 0.3, plain + rough * 0.12);
  const tone = 0.85 - dent * 0.72 + (y > 0 ? -0.1 : 0.12) * ramp(0.6, 0.4, plain);
  return [tone * 0.95, tone * 0.97, tone, Math.max(ramp(0.56, 0.46, plain + rough * 0.2), scratch * 0.7) * border];
});

/** 2 x 2 different splashes of blood, seen from above. */
export const bloodSheet = () => sheet(256, 2, (x, y, picture) => {
  const rough = tileFbm(x * 0.2 + 0.5, y * 0.2 + 0.5, 12, 4, 121 + picture) - 0.5;
  const plain = Math.hypot(x, y);
  const angle = Math.atan2(y, x);
  // Runs out in points, with drops thrown further
  const points = Math.max(Math.sin(angle * (5 + picture) + picture * 2 + rough * 5), 0) ** 3 * 0.24;
  const pool = ramp(0.03, -0.05, plain - 0.42 - points + rough * 0.45);
  const drops = ramp(0.64, 0.68, tileFbm(x * 0.2 + 0.5, y * 0.2 + 0.5, 40, 2, 131 + picture)) * ramp(0.92, 0.6, plain);
  const alpha = Math.max(pool, drops) * ramp(1, 0.85, plain);
  const thick = 1 - 0.4 * ramp(0.5, 0.1, plain + rough * 0.4);
  return [0.5 * thick, 0.03 * thick, 0.035 * thick, alpha * 0.93];
});

/** 4 x 4 pictures of one ball of fire, from white hot to the last red rags. */
export const fireSheet = () => sheet(512, 4, (x, y, picture) => {
  const age = picture / 15;
  const [u, v] = [x * 0.17 + 0.5, y * 0.17 + 0.5 - age * 0.08];
  const lumps = tileFbm(u, v, 10, 5, 91);
  const holes = tileFbm(u, v, 20, 4, 92);
  const r = Math.hypot(x, y) + (lumps - 0.5) * (0.6 + age * 0.7);
  const heat = ramp(0.92, 0.1, r) * (1.25 - age * 0.75) - ramp(0.35, 0.65, holes) * age * 0.9;
  const alpha = ramp(0.02, 0.3, heat) * ramp(1, 0.8, Math.hypot(x, y));
  return [ramp(0, 0.35, heat), ramp(0.12, 0.85, heat) * 0.9, ramp(0.55, 1.15, heat) * 0.8, alpha];
});

/** Black in the middle, with earth thrown outwards. */
export const scorchSheet = () => sheet(256, 1, (x, y) => {
  const r = Math.hypot(x, y);
  const angle = Math.atan2(y, x);
  const rough = tileFbm(x * 0.4 + 0.5, y * 0.4 + 0.5, 14, 5, 101) - 0.5;
  // Rays, uneven in length
  const ray = 0.5 + 0.5 * Math.sin(angle * 13 + Math.sin(angle * 4) * 2.5 + rough * 9);
  const reach = 0.62 + ray * 0.12 + 0.08 * Math.sin(angle * 3 + 1) + rough * 0.8;
  const clods = ramp(0.6, 0.72, tileFbm(x * 0.4 + 0.5, y * 0.4 + 0.5, 34, 3, 102)) * ramp(1, 0.55, r); // thrown further
  const burnt = ramp(0.42, 0.1, r + rough * 0.5);
  const alpha = Math.max(ramp(reach, reach * 0.3, r), clods) * ramp(1, 0.85, r);
  const tone = 0.2 * (1 - burnt * 0.8) * (0.8 + rough);
  return [tone * 1.15, tone * 0.95, tone * 0.75, alpha * 0.95];
});
