import { Vector3 } from 'three';

export interface HeightFieldOptions {
  /** Row by row from north (-z) to south (+z), each row from west (-x) to east (+x). */
  samples: ArrayLike<number>;
  /** Samples per side. */
  size: number;
  /** Metres between samples. */
  spacing: number;
  /** height = minHeight + sample * heightScale */
  minHeight?: number;
  heightScale?: number;
}

/** A piece of ground to level, such as for a building. */
export interface LevelArea {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Height it gets. */
  level: number;
  /** Metres outside it over which the ground goes back to what it was. */
  margin: number;
}

const SHORE = 1.5; // metres from the edge of the water to the bed on one side and the top of the bank on the other
const LEVEE = 4; // metres over which a filled bank runs out

/** A square grid of heights centred on x = 0, z = 0. */
export class HeightField {
  readonly size: number;
  readonly spacing: number;
  /** Distance from the centre to an edge. */
  readonly halfExtent: number;
  private readonly samples: ArrayLike<number>;
  private readonly minHeight: number;
  private readonly heightScale: number;

  constructor({ samples, size, spacing, minHeight = 0, heightScale = 1 }: HeightFieldOptions) {
    if (samples.length !== size * size) {
      throw new Error(`Expected ${size * size} height samples, got ${samples.length}`);
    }
    this.samples = samples;
    this.size = size;
    this.spacing = spacing;
    this.halfExtent = ((size - 1) * spacing) / 2;
    this.minHeight = minHeight;
    this.heightScale = heightScale;
  }

  /** Height of one sample. Out-of-range indices use the nearest edge. */
  sample(col: number, row: number): number {
    const last = this.size - 1;
    const c = Math.min(Math.max(col, 0), last);
    const r = Math.min(Math.max(row, 0), last);
    return this.minHeight + this.samples[r * this.size + c]! * this.heightScale;
  }

  /** Surface height, exactly matching the full-detail ChunkedTerrain mesh. */
  heightAt(x: number, z: number): number {
    const last = this.size - 1;
    const gx = Math.min(Math.max((x + this.halfExtent) / this.spacing, 0), last);
    const gz = Math.min(Math.max((z + this.halfExtent) / this.spacing, 0), last);
    const col = Math.min(Math.floor(gx), last - 1);
    const row = Math.min(Math.floor(gz), last - 1);
    const u = gx - col;
    const v = gz - row;
    const ne = this.sample(col + 1, row);
    const sw = this.sample(col, row + 1);
    // Each cell is split along its north-east to south-west diagonal.
    if (u + v <= 1) {
      const nw = this.sample(col, row);
      return nw + (ne - nw) * u + (sw - nw) * v;
    }
    const se = this.sample(col + 1, row + 1);
    return se + (sw - se) * (1 - u) + (ne - se) * (1 - v);
  }

  /**
   * A copy with a channel for a river along evenly spaced points. The bed lies below the water, and the banks are
   * filled up where they were too low to hold it. Ground further off stays as it was measured.
   */
  withChannel(course: readonly { x: number; z: number; level: number; half: number }[], depth = 0.35): HeightField {
    const { size, spacing, halfExtent, minHeight, heightScale } = this;
    const near = new Map<number, { away: number; level: number; half: number }>();
    const at = (value: number) => (value + halfExtent) / spacing;
    for (let i = 1; i < course.length; i++) {
      const [a, b] = [course[i - 1]!, course[i]!];
      const [dx, dz] = [b.x - a.x, b.z - a.z];
      const reach = Math.max(a.half, b.half) + SHORE + LEVEE;
      for (let row = Math.max(Math.ceil(at(Math.min(a.z, b.z) - reach)), 0); row <= Math.min(at(Math.max(a.z, b.z) + reach), size - 1); row++) {
        for (let col = Math.max(Math.ceil(at(Math.min(a.x, b.x) - reach)), 0); col <= Math.min(at(Math.max(a.x, b.x) + reach), size - 1); col++) {
          const [x, z] = [col * spacing - halfExtent - a.x, row * spacing - halfExtent - a.z];
          const t = Math.min(Math.max((x * dx + z * dz) / (dx * dx + dz * dz), 0), 1);
          const away = Math.hypot(x - dx * t, z - dz * t);
          const key = row * size + col;
          if (away < (near.get(key)?.away ?? reach)) near.set(key, { away, level: a.level + (b.level - a.level) * t, half: a.half + (b.half - a.half) * t });
        }
      }
    }
    const samples = Float32Array.from(this.samples);
    for (const [key, { away, level, half }] of near) {
      const ground = minHeight + samples[key]! * heightScale;
      // From the bed up to the bank, crossing the water about at `half`. An even slope gives a smooth shoreline.
      const t = Math.min(Math.max((away - half + SHORE) / (2 * SHORE), 0), 1);
      const shore = level - depth + t * 2 * depth - Math.max(away - half - SHORE, 0) * ((2 * depth) / LEVEE);
      samples[key] = (shore + Math.max(ground - shore, 0) * t * t - minHeight) / heightScale;
    }
    return new HeightField({ samples, size, spacing, minHeight, heightScale });
  }

  /** A copy with some areas made level, one after another. The rest stays as it was measured. */
  withLevels(areas: readonly LevelArea[]): HeightField {
    const { size, spacing, halfExtent, minHeight, heightScale } = this;
    const samples = Float32Array.from(this.samples);
    const at = (value: number) => (value + halfExtent) / spacing;
    for (const { minX, maxX, minZ, maxZ, level, margin } of areas) {
      for (let row = Math.max(Math.ceil(at(minZ - margin)), 0); row <= Math.min(at(maxZ + margin), size - 1); row++) {
        for (let col = Math.max(Math.ceil(at(minX - margin)), 0); col <= Math.min(at(maxX + margin), size - 1); col++) {
          const [x, z] = [col * spacing - halfExtent, row * spacing - halfExtent];
          const away = Math.hypot(Math.max(minX - x, 0, x - maxX), Math.max(minZ - z, 0, z - maxZ));
          const share = margin > 0 ? Math.max(1 - away / margin, 0) : Number(away === 0);
          const key = row * size + col;
          samples[key]! += ((level - minHeight) / heightScale - samples[key]!) * share;
        }
      }
    }
    return new HeightField({ samples, size, spacing, minHeight, heightScale });
  }

  /** Smoothed unit normal at a sample. */
  normal(col: number, row: number, target = new Vector3()): Vector3 {
    return target.set(
      this.sample(col - 1, row) - this.sample(col + 1, row),
      2 * this.spacing,
      this.sample(col, row - 1) - this.sample(col, row + 1),
    ).normalize();
  }
}

interface HeightFieldFile {
  data: string;
  size: number;
  spacing: number;
  minHeight: number;
  heightScale: number;
}

/** Loads a JSON description and the little-endian 16-bit file it points to. */
export async function loadHeightField(url: string): Promise<HeightField> {
  const get = async (address: string) => {
    const response = await fetch(address);
    if (!response.ok) throw new Error(`Could not load ${address}: ${response.status}`);
    return response;
  };
  const jsonUrl = new URL(url, document.baseURI).href;
  const info = (await (await get(jsonUrl)).json()) as HeightFieldFile;
  const buffer = await (await get(new URL(info.data, jsonUrl).href)).arrayBuffer();
  return new HeightField({ ...info, samples: new Uint16Array(buffer) });
}
