import { BufferAttribute, BufferGeometry, Group, Mesh, Vector3, type Material } from 'three';
import type { Area } from '../nature/scatter';
import { DEEPEST, keepOutside } from '../player/keepOutside';
import type { HeightField } from './HeightField';

export interface CliffFacesOptions {
  /** Not disposed. Must not need texture coordinates: see rockySnow. */
  material: Material;
  /** Where to make cliffs. Default: everywhere. */
  area?: Area;
  /** Degrees at which ground begins to turn into cliff, and at which it is all cliff. */
  from?: number;
  full?: number;
  /** Metres from the viewer within which they are made. Further off the ground itself has to do. */
  reach?: number;
}

const CHUNK = 48; // metres
const LONGEST = 1.15; // metres, of the edges of its triangles
const LEDGE = 3.4; // metres from one ledge to the next, about
const BULGE = 1.1;
const CELL = 2; // metres, of the squares its triangles are sorted into
const LEAN = 2.5; // metres each side over which the way out of a face is measured

const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp = (t: number) => Math.min(Math.max(t, 0), 1);
function dice(x: number, y: number, z: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
/** Smooth random value at a point in space, 0 to 1. */
function lumps(x: number, y: number, z: number): number {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const [u, v, w] = [smooth(x - i), smooth(y - j), smooth(z - k)];
  const row = (b: number, c: number) => dice(i, j + b, k + c) * (1 - u) + dice(i + 1, j + b, k + c) * u;
  return (row(0, 0) * (1 - v) + row(1, 0) * v) * (1 - w) + (row(0, 1) * (1 - v) + row(1, 1) * v) * w;
}

/**
 * Rock faces with ledges and overhangs, laid over ground that is too steep for a height map to show well.
 * They follow the ground, so what is documented about its shape still holds. Call `update()` every frame.
 */
export class CliffFaces extends Group {
  private readonly chunks: { x: number; z: number; y: number; mesh?: Mesh<BufferGeometry, Material>; cells?: Map<string, number[]> }[] = [];
  private readonly material: Material;
  private readonly from: number;
  private readonly full: number;
  private readonly reach: number;
  private readonly normal = new Vector3();
  private readonly out = new Vector3();

  constructor(private readonly field: HeightField, options: CliffFacesOptions) {
    super();
    const { material, area, from = 50, full = 58, reach = 330 } = options;
    this.material = material;
    this.from = Math.cos((from * Math.PI) / 180);
    this.full = Math.cos((full * Math.PI) / 180);
    this.reach = reach;
    const edge = field.halfExtent - CHUNK;
    const inside = area ?? { minX: -edge, maxX: edge, minZ: -edge, maxZ: edge };
    for (let z = Math.ceil(inside.minZ / CHUNK) * CHUNK; z + CHUNK <= inside.maxZ; z += CHUNK) {
      for (let x = Math.ceil(inside.minX / CHUNK) * CHUNK; x + CHUNK <= inside.maxX; x += CHUNK) {
        let steep = 0;
        for (let dz = 0; dz < CHUNK; dz += field.spacing) {
          for (let dx = 0; dx < CHUNK; dx += field.spacing) if (this.share(x + dx, z + dz) > 0.5) steep++;
        }
        if (steep > 3) this.chunks.push({ x, z, y: field.heightAt(x + CHUNK / 2, z + CHUNK / 2) });
      }
    }
  }

  /** How many pieces exist now, and how many there could be. */
  get built(): [number, number] {
    return [this.children.length, this.chunks.length];
  }

  /** Makes the pieces that have come near, nearest first, and lets go of those left behind. */
  update(viewer: Vector3, maxBuilds = 1): void {
    const missing: { chunk: CliffFaces['chunks'][number]; away: number }[] = [];
    for (const chunk of this.chunks) {
      const away = Math.hypot(chunk.x + CHUNK / 2 - viewer.x, chunk.y - viewer.y, chunk.z + CHUNK / 2 - viewer.z);
      if (!chunk.mesh && away < this.reach) missing.push({ chunk, away });
      else if (chunk.mesh && away > this.reach * 1.2) {
        chunk.mesh.geometry.dispose();
        this.remove(chunk.mesh);
        chunk.mesh = chunk.cells = undefined;
      }
    }
    if (missing.length === 0) return;
    missing.sort((a, b) => a.away - b.away);
    for (const { chunk } of missing.slice(0, maxBuilds)) {
      chunk.mesh = this.build(chunk.x, chunk.z);
      this.add(chunk.mesh);
    }
  }

  /** The point of the rock face over a place on the ground, and the way it faces there. */
  faceAt(x: number, z: number, target = new Vector3()): { place: Vector3; out: Vector3; share: number } {
    const share = this.share(x, z);
    const out = this.normal.clone();
    return { place: this.shape(x, z, target), out, share };
  }

  /**
   * Keeps people from putting their head into a face that leans out over them. Fits the character motor's `obstacles`.
   * Only acts on someone who stands on gentler ground in front of it.
   */
  readonly resolve = (position: Vector3, radius: number): void => {
    const { field } = this;
    if (this.share(position.x, position.z) > 0 || position.y > field.heightAt(position.x, position.z) + 1) return;
    const clear = radius + 0.75;
    let pushX = 0;
    let pushZ = 0;
    for (let i = 0; i < 8; i++) {
      const x = Math.cos((i * Math.PI) / 4);
      const z = Math.sin((i * Math.PI) / 4);
      const near = this.share(position.x + x * clear, position.z + z * clear);
      if (near < 0.9 || field.heightAt(position.x + x * clear, position.z + z * clear) < position.y + 0.6) continue;
      pushX -= x;
      pushZ -= z;
    }
    const length = Math.hypot(pushX, pushZ);
    if (length < 0.1) return;
    position.x += (pushX / length) * 0.06;
    position.z += (pushZ / length) * 0.06;
  };

  /**
   * Keeps the eyes out of the rock, which stands out further than the ground that people walk and slide on.
   * Fits the first-person controller's `clearView`.
   */
  readonly clearView = (eye: Vector3, clear: number): void => {
    const { field, out } = this;
    const { x, z } = eye;
    out.set(field.heightAt(x - LEAN, z) - field.heightAt(x + LEAN, z), 0, field.heightAt(x, z - LEAN) - field.heightAt(x, z + LEAN));
    if (out.lengthSq() < 1e-6) return;
    out.normalize();
    const reach = DEEPEST + clear;
    const corners: number[] = [];
    for (const chunk of this.chunks) {
      // The rock leans out of its own square
      if (!chunk.mesh || x < chunk.x - reach || x > chunk.x + CHUNK + reach || z < chunk.z - reach || z > chunk.z + CHUNK + reach) continue;
      chunk.cells ??= sorted(chunk.mesh.geometry);
      corners.length = 0;
      const [endX, endZ] = [x + out.x * DEEPEST, z + out.z * DEEPEST];
      for (let column = Math.floor((Math.min(x, endX) - clear) / CELL); column <= (Math.max(x, endX) + clear) / CELL; column++) {
        for (let row = Math.floor((Math.min(z, endZ) - clear) / CELL); row <= (Math.max(z, endZ) + clear) / CELL; row++) {
          for (const corner of chunk.cells.get(`${column} ${row}`) ?? []) corners.push(corner);
        }
      }
      if (corners.length > 0) keepOutside(eye, out, clear, chunk.mesh.geometry, corners);
    }
  };

  dispose(): void {
    for (const { mesh } of this.chunks) mesh?.geometry.dispose();
    this.removeFromParent();
  }

  /** How much of a cliff the ground is here, 0 to 1. Leaves its direction in `normal`. */
  private share(x: number, z: number): number {
    const { field } = this;
    const d = field.spacing * 0.75;
    const here = field.heightAt(x, z);
    const [west, east, north, south] = [field.heightAt(x - d, z), field.heightAt(x + d, z), field.heightAt(x, z - d), field.heightAt(x, z + d)];
    this.normal.set(west - east, 2 * d, north - south).normalize();
    // The steeper side counts, or a corner between two walls would pass for level ground
    const rise = Math.hypot(Math.max(Math.abs(west - here), Math.abs(east - here)), Math.max(Math.abs(north - here), Math.abs(south - here))) / d;
    return smooth(clamp((this.from - 1 / Math.hypot(rise, 1)) / (this.from - this.full)));
  }

  private shape(x: number, z: number, target: Vector3): Vector3 {
    const share = this.share(x, z);
    const y = this.field.heightAt(x, z);
    if (share === 0) return target.set(x, y - 0.06, z); // just under the snow
    const { normal } = this;
    // Steps: straight up, then a ledge. They come and go, or the face would look like a stack of shelves.
    const ledges = clamp((lumps(x / 9 + 5, y / 6, z / 9) - 0.46) * 5);
    const step = y / LEDGE + lumps(x / 14, y / 17, z / 14) * 7 + lumps(x / 4, y / 6, z / 4) * 0.9;
    const part = step - Math.floor(step);
    const tall = 0.55 + 0.4 * dice(Math.floor(step), Math.floor(x / 9), Math.floor(z / 9));
    const lift = (Math.min(part / tall, 1) ** 0.8 * 0.92 + part * 0.08 - part) * LEDGE * ledges;
    // Blocks standing out, leaning over towards their top
    const block = Math.round(lumps(x / 2.6 + 9, y / 2.1, z / 2.6) * 4) / 4;
    const out = 0.12 + BULGE * (lumps(x / 6, y / 5, z / 6) * 0.8 + block * 0.6 + Math.min(part / tall, 1) * 0.6 * ledges) + lumps(x * 1.3, y * 1.1, z * 1.3) * 0.22;
    const flat = Math.hypot(normal.x, normal.z) || 1;
    const push = share * out;
    return target.set(x + (normal.x / flat) * push, y + share * Math.max(lift, 0) - (1 - share) * 0.06, z + (normal.z / flat) * push);
  }

  private build(left: number, back: number): Mesh<BufferGeometry, Material> {
    const { spacing } = this.field;
    // Points on the ground, by place, and where the rock has them
    const points: number[] = [];
    const ground: number[] = [];
    const known = new Map<string, number>();
    const target = new Vector3();
    const add = (x: number, z: number) => {
      const key = `${x} ${z}`;
      let v = known.get(key);
      if (v === undefined) {
        v = known.size;
        known.set(key, v);
        ground.push(x, this.field.heightAt(x, z), z);
        this.shape(x, z, target);
        points.push(target.x, target.y, target.z);
      }
      return v;
    };
    // Splits every edge that is too long in the middle. Both sides of an edge do the same, so no gaps open.
    const triangles: number[] = [];
    const inner: boolean[] = [];
    const split = (a: number, b: number, c: number, inside: boolean) => {
      const length = (p: number, q: number) => Math.hypot(ground[p * 3]! - ground[q * 3]!, ground[p * 3 + 1]! - ground[q * 3 + 1]!, ground[p * 3 + 2]! - ground[q * 3 + 2]!);
      const [ab, bc, ca] = [length(a, b), length(b, c), length(c, a)];
      const longest = Math.max(ab, bc, ca);
      if (longest <= LONGEST) {
        triangles.push(a, b, c);
        inner.push(inside);
        return;
      }
      const middle = (p: number, q: number) => add((ground[p * 3]! + ground[q * 3]!) / 2, (ground[p * 3 + 2]! + ground[q * 3 + 2]!) / 2);
      if (longest === ab) {
        const m = middle(a, b);
        split(a, m, c, inside);
        split(m, b, c, inside);
      } else if (longest === bc) {
        const m = middle(b, c);
        split(a, b, m, inside);
        split(a, m, c, inside);
      } else {
        const m = middle(c, a);
        split(a, b, m, inside);
        split(m, b, c, inside);
      }
    };
    // One more all round, to get the light right at the seams
    for (let z = back - spacing; z < back + CHUNK + spacing; z += spacing) {
      for (let x = left - spacing; x < left + CHUNK + spacing; x += spacing) {
        const corners = [[x, z], [x, z + spacing], [x + spacing, z], [x + spacing, z + spacing]] as const;
        if (corners.every(([cx, cz]) => this.share(cx, cz) === 0)) continue;
        const [nw, sw, ne, se] = corners.map(([cx, cz]) => add(cx, cz)) as [number, number, number, number];
        const inside = x >= left && z >= back && x < left + CHUNK && z < back + CHUNK;
        split(nw, sw, ne, inside);
        split(ne, sw, se, inside);
      }
    }
    const normals = new Float32Array(points.length);
    const [p, a, b] = [new Vector3(), new Vector3(), new Vector3()];
    const kept = new Map<number, number>();
    const index: number[] = [];
    for (let t = 0; t < inner.length; t++) {
      const corners = [triangles[t * 3]!, triangles[t * 3 + 1]!, triangles[t * 3 + 2]!];
      p.fromArray(points, corners[0]! * 3);
      a.fromArray(points, corners[1]! * 3).sub(p).cross(b.fromArray(points, corners[2]! * 3).sub(p));
      for (const v of corners) {
        normals[v * 3]! += a.x;
        normals[v * 3 + 1]! += a.y;
        normals[v * 3 + 2]! += a.z;
        if (!inner[t]) continue;
        if (!kept.has(v)) kept.set(v, kept.size);
        index.push(kept.get(v)!);
      }
    }
    const position = new Float32Array(kept.size * 3);
    const normal = new Float32Array(kept.size * 3);
    for (const [from, to] of kept) {
      p.fromArray(points, from * 3).toArray(position, to * 3);
      p.fromArray(normals, from * 3).normalize().toArray(normal, to * 3);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(position, 3));
    geometry.setAttribute('normal', new BufferAttribute(normal, 3));
    geometry.setIndex(index);
    const mesh = new Mesh(geometry, this.material);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
}

/** The corners of its triangles by the squares they touch, seen from above. */
function sorted({ index, attributes: { position } }: BufferGeometry): Map<string, number[]> {
  const cells = new Map<string, number[]>();
  for (let i = 0; i < index!.count; i += 3) {
    const [a, b, c] = [index!.getX(i), index!.getX(i + 1), index!.getX(i + 2)];
    const [xs, zs] = [[a, b, c].map((v) => position!.getX(v) / CELL), [a, b, c].map((v) => position!.getZ(v) / CELL)];
    for (let column = Math.floor(Math.min(...xs)); column <= Math.max(...xs); column++) {
      for (let row = Math.floor(Math.min(...zs)); row <= Math.max(...zs); row++) {
        const cell = cells.get(`${column} ${row}`);
        if (cell) cell.push(a, b, c);
        else cells.set(`${column} ${row}`, [a, b, c]);
      }
    }
  }
  return cells;
}
