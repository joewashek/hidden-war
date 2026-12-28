import {
  DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, SRGBColorSpace,
} from 'three';

const fade = (t: number) => t * t * (3 - 2 * t);
const wrap = (value: number, period: number) => ((value % period) + period) % period;

/** Random whole number, 0 to 4294967295. Row and seed are mixed in by the caller. */
function hash(x: number, mixed: number): number {
  let h = Math.imul(x + 1, 374761393) ^ mixed;
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Smooth random value, 0 to 1. Repeats seamlessly over u, v = 0 to 1. */
export function tileNoise(u: number, v: number, cellsU: number, cellsV = cellsU, seed = 0): number {
  // Runs millions of times per texture, so it avoids closures and repeated work.
  const x = u * cellsU;
  const y = v * cellsV;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const left = wrap(x0, cellsU);
  const right = left + 1 === cellsU ? 0 : left + 1;
  const low = wrap(y0, cellsV);
  const high = low + 1 === cellsV ? 0 : low + 1;
  const seedMix = Math.imul(seed + 1, 1274126177);
  const lowMix = Math.imul(low + 1, 668265263) ^ seedMix;
  const highMix = Math.imul(high + 1, 668265263) ^ seedMix;
  const fx = fade(x - x0);
  const fy = fade(y - y0);
  const a = hash(left, lowMix) / 4294967295;
  const b = hash(left, highMix) / 4294967295;
  const top = a + (hash(right, lowMix) / 4294967295 - a) * fx;
  const bottom = b + (hash(right, highMix) / 4294967295 - b) * fx;
  return top + (bottom - top) * fy;
}

/** Several layers of tileNoise, each finer and fainter. 0 to 1, seamless. */
export function tileFbm(u: number, v: number, cells: number, octaves = 4, seed = 0): number {
  let sum = 0;
  let total = 0;
  for (let i = 0, weight = 1; i < octaves; i++, weight /= 2) {
    sum += tileNoise(u, v, cells * 2 ** i, cells * 2 ** i, seed + i) * weight;
    total += weight;
  }
  return sum / total;
}

/** Red, green, blue and optional alpha, each 0 to 1, as seen on screen (sRGB). */
export type Pixel = readonly [number, number, number, number?];

/** Calls `paint` for every pixel. v = 0 is the bottom. */
export function paintTexture(size: number, paint: (u: number, v: number) => Pixel): DataTexture {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0, i = 0; y < size; y++) {
    for (let x = 0; x < size; x++, i += 4) {
      const [r, g, b, a = 1] = paint((x + 0.5) / size, (y + 0.5) / size);
      data[i] = r * 255;
      data[i + 1] = g * 255;
      data[i + 2] = b * 255;
      data[i + 3] = a * 255;
    }
  }
  const texture = new DataTexture(new Uint8Array(data.buffer), size, size, RGBAFormat);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}
