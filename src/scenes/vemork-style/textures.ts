import { paintTexture, tileFbm, tileNoise, type Pixel } from '@lib/textures/proceduralTexture';

// Generated stand-ins at early-2000s sizes. Real photo textures should replace them.

const mix = (a: Pixel, b: Pixel, t: number): Pixel => [
  a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t,
];
const step = (low: number, high: number, x: number) => {
  const t = Math.min(Math.max((x - low) / (high - low), 0), 1);
  return t * t * (3 - 2 * t);
};
const shade = ([r, g, b]: Pixel, k: number): Pixel => [r * k, g * k, b * k];

/** Board-marked concrete. Covers 4 x 4 m. */
export const concrete = () => paintTexture(512, (u, v) => {
  const blotch = tileFbm(u, v, 4, 5, 1);
  const grain = tileNoise(u, v, 256, 256, 2);
  const streak = step(0.55, 0.9, tileNoise(u, v, 40, 3, 3)) * step(0.3, 0.7, tileFbm(u, v, 3, 2, 4));
  const board = (v * 8) % 1;
  const seam = step(0.05, 0, Math.min(board, 1 - board));
  const boardTone = tileNoise(u, Math.floor(v * 8) / 8, 1, 8, 5);
  const tie = step(0.028, 0.02, Math.hypot(((u * 4) % 1) - 0.5, (((v * 4) % 1) - 0.5)));
  const tone = 0.8 + blotch * 0.35 + (grain - 0.5) * 0.12 + (boardTone - 0.5) * 0.1;
  return shade([0.5, 0.49, 0.47], tone * (1 - streak * 0.35) * (1 - seam * 0.3) * (1 - tie * 0.45));
});

/** Wind-packed snow. Covers 6 x 6 m. */
export const snow = () => paintTexture(512, (u, v) => {
  const drift = tileFbm(u, v, 5, 4, 11);
  const ripple = tileNoise(u + drift * 0.08, v, 10, 60, 12);
  const grain = tileNoise(u, v, 256, 256, 13);
  return shade([0.86, 0.9, 0.96], 0.8 + drift * 0.2 + ripple * 0.07 + (grain - 0.5) * 0.08);
});

/** A steel-framed factory window, 3 x 4 panes, unlit inside. Covers one window. */
export const window = () => paintTexture(256, (u, v) => {
  const px = (u * 3) % 1;
  const py = (v * 4) % 1;
  const bar = Math.min(px, 1 - px) / 3 < 0.014 || Math.min(py, 1 - py) / 4 < 0.012;
  const dirt = tileFbm(u, v, 6, 4, 21);
  if (bar) return shade([0.24, 0.25, 0.25], 0.8 + dirt * 0.4);
  const frost = step(0.35, 0, Math.min(px, 1 - px) + py * 0.8) * (0.4 + dirt * 0.6);
  const pane = 0.8 + tileNoise(Math.floor(u * 3) / 3, Math.floor(v * 4) / 4, 3, 4, 22) * 0.5;
  return mix(shade([0.09, 0.11, 0.14], pane + dirt * 0.4), [0.62, 0.68, 0.75], frost * 0.7);
});

/** Riveted steel double door with rust. Covers one door. */
export const steelDoor = () => paintTexture(256, (u, v) => {
  const leaf = (u * 2) % 1;
  const edge = Math.min(leaf, 1 - leaf);
  const band = Math.abs(((v * 3 + 0.5) % 1) - 0.5) / 3;
  const rust = step(0.5, 0.8, tileFbm(u, v, 6, 5, 31) + (1 - v) * 0.15);
  const rivet = Math.hypot((((u * 16) % 1) - 0.5) / 16, band) < 0.009
    || Math.hypot(edge / 2 - 0.022, (((v * 14) % 1) - 0.5) / 14) < 0.008;
  const handle = Math.abs(u - 0.545) < 0.012 && Math.abs(v - 0.47) < 0.05;
  let k = 0.85 + tileFbm(u, v, 8, 3, 32) * 0.3;
  if (band < 0.022 || edge < 0.075) k *= 1.2;
  if (edge < 0.012) k *= 0.25;
  if (rivet) k *= 1.35;
  if (handle) return [0.12, 0.12, 0.12];
  return shade(mix([0.25, 0.31, 0.29], [0.36, 0.2, 0.12], rust), k);
});

/** Coarse wool, grey-green. Covers 0.5 x 0.5 m. */
export const wool = () => paintTexture(256, (u, v) => {
  const weave = 0.5 + 0.25 * (Math.sin((u + v) * 2 * Math.PI * 48) + Math.sin((u - v) * 2 * Math.PI * 48) * 0.5);
  return shade([0.33, 0.36, 0.32], 0.72 + weave * 0.16 + tileFbm(u, v, 6, 4, 41) * 0.4);
});

/** Dented painted steel for barrels. Covers one turn around. */
export const barrel = () => paintTexture(256, (u, v) => {
  const rust = step(0.48, 0.75, tileFbm(u, v, 5, 5, 51));
  const ring = Math.abs(((v * 3) % 1) - 0.5) < 0.04 ? 1.3 : 1;
  return shade(mix([0.24, 0.27, 0.3], [0.4, 0.23, 0.13], rust), ring * (0.75 + tileFbm(u, v, 8, 3, 52) * 0.5));
});

/** Chain-link mesh, see-through between the wires. Covers 0.5 x 0.5 m. */
export const chainLink = () => paintTexture(128, (u, v) => {
  const near = (x: number) => Math.abs((((x * 8) % 1) + 1) % 1 - 0.5);
  const wire = Math.min(near(u + v), near(u - v));
  return [0.42, 0.44, 0.46, wire < 0.1 ? 1 : 0];
});

/** Wraps a sphere. The face looks towards +z, at u = 0.25. */
export const face = () => paintTexture(256, (u, v) => {
  const x = (u - 0.25) * 2 * Math.PI; // radians from the nose
  const y = (v - 0.5) * Math.PI;
  const spot = (cx: number, cy: number, rx: number, ry: number) =>
    step(1, 0.55, Math.hypot((Math.abs(x) - cx) / rx, (y - cy) / ry));
  let skin: Pixel = shade([0.74, 0.55, 0.45], 0.9 + tileFbm(u, v, 12, 3, 61) * 0.2);
  skin = mix(skin, [0.8, 0.42, 0.36], Math.max(spot(0.62, -0.22, 0.3, 0.25), spot(0, -0.12, 0.13, 0.16)) * 0.55);
  skin = mix(skin, [0.38, 0.29, 0.25], step(-0.4, -0.8, y) * 0.45); // stubble
  skin = mix(skin, [0.4, 0.26, 0.21], spot(0.36, 0.1, 0.24, 0.17) * 0.6); // eye sockets
  skin = mix(skin, [0.8, 0.78, 0.74], spot(0.36, 0.08, 0.13, 0.06));
  skin = mix(skin, [0.1, 0.12, 0.15], spot(0.36, 0.08, 0.055, 0.065));
  skin = mix(skin, [0.22, 0.16, 0.12], spot(0.38, 0.27, 0.22, 0.05) * 0.9); // brows
  skin = mix(skin, [0.45, 0.24, 0.21], spot(0, -0.55, 0.26, 0.05) * 0.85); // mouth
  return skin;
});

/** Soft round glow for sprites, brightest in the middle. */
export const glow = () => paintTexture(128, (u, v) => {
  const d = Math.min(Math.hypot(u - 0.5, v - 0.5) * 2, 1);
  return [1, 1, 1, (1 - d) ** 3];
});
