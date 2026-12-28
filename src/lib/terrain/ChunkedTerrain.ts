import {
  BufferAttribute, BufferGeometry, Color, Group, Mesh, Vector3, type Material,
} from 'three';
import type { HeightField } from './HeightField';

export interface ChunkedTerrainOptions {
  /** Not disposed by the terrain. Needs `vertexColors: true` to show `colorAt`. */
  material: Material;
  /** Cells along a chunk's side. Must divide the height field evenly. */
  chunkCells?: number;
  /** Finest first: use every `stride`-th sample up to `distance` metres away. */
  levels?: { stride: number; distance: number }[];
  /** Colours a vertex from its height and normal. */
  colorAt?(height: number, normal: Vector3, target: Color): void;
}

interface Chunk {
  mesh: Mesh<BufferGeometry, Material>;
  col: number;
  row: number;
  level: number;
}

const DEFAULT_LEVELS = [
  { stride: 1, distance: 350 },
  { stride: 2, distance: 800 },
  { stride: 5, distance: 1800 },
  { stride: 10, distance: Infinity },
];

/**
 * Terrain mesh split into chunks that get coarser with distance. Texture
 * coordinates are in metres: set a map's `repeat` to 1 / its size. Call
 * `update()` every frame and `dispose()` when done.
 */
export class ChunkedTerrain extends Group {
  private readonly field: HeightField;
  private readonly chunkCells: number;
  private readonly levels: { stride: number; distance: number }[];
  private readonly colorAt?: ChunkedTerrainOptions['colorAt'];
  private readonly chunks: Chunk[] = [];
  private readonly local = new Vector3();

  constructor(field: HeightField, options: ChunkedTerrainOptions) {
    super();
    const { material, chunkCells = 100, levels = DEFAULT_LEVELS, colorAt } = options;
    if ((field.size - 1) % chunkCells !== 0 || levels.some((l) => chunkCells % l.stride !== 0)) {
      throw new Error('chunkCells must divide the height field, and every stride must divide chunkCells');
    }
    this.field = field;
    this.chunkCells = chunkCells;
    this.levels = levels;
    this.colorAt = colorAt;

    for (let row = 0; row < field.size - 1; row += chunkCells) {
      for (let col = 0; col < field.size - 1; col += chunkCells) {
        const mesh = new Mesh<BufferGeometry, Material>(new BufferGeometry(), material);
        const chunk = { mesh, col, row, level: levels.length - 1 };
        this.build(chunk);
        this.chunks.push(chunk);
        this.add(mesh);
      }
    }
  }

  /**
   * Rebuilds chunks whose detail no longer suits the viewer, nearest first.
   * `maxBuilds` spreads the work over frames; pass Infinity to finish at once.
   */
  update(viewer: Vector3, maxBuilds = 2): void {
    this.worldToLocal(this.local.copy(viewer));
    const pending: { chunk: Chunk; level: number; distance: number }[] = [];
    for (const chunk of this.chunks) {
      const distance = this.distanceTo(chunk);
      let level = this.levels.findIndex((l) => distance <= l.distance);
      if (level < 0) level = this.levels.length - 1;
      // Only drop detail once clearly past the limit, so it doesn't flicker.
      if (level > chunk.level && distance < this.levels[chunk.level]!.distance * 1.15) continue;
      if (level !== chunk.level) pending.push({ chunk, level, distance });
    }
    pending.sort((a, b) => a.distance - b.distance);
    for (const { chunk, level } of pending.slice(0, maxBuilds)) {
      chunk.level = level;
      this.build(chunk);
    }
  }

  dispose(): void {
    for (const { mesh } of this.chunks) mesh.geometry.dispose();
  }

  private distanceTo({ mesh, col, row }: Chunk): number {
    const { spacing, halfExtent } = this.field;
    const width = this.chunkCells * spacing;
    const x = col * spacing - halfExtent;
    const z = row * spacing - halfExtent;
    const box = mesh.geometry.boundingBox!;
    const outside = (value: number, low: number, high: number) => Math.max(low - value, 0, value - high);
    return Math.hypot(
      outside(this.local.x, x, x + width),
      outside(this.local.y, box.min.y, box.max.y),
      outside(this.local.z, z, z + width),
    );
  }

  private build(chunk: Chunk): void {
    const { field, chunkCells } = this;
    const { stride } = this.levels[chunk.level]!;
    const cells = chunkCells / stride;
    const side = cells + 1;
    const skirtDepth = stride * field.spacing * 2;
    const count = side * side + 4 * cells;
    const positions = new Float32Array(count * 3);
    const normals = new Float32Array(count * 3);
    const uvs = new Float32Array(count * 2);
    const colors = this.colorAt && new Float32Array(count * 3);
    const indices = new Uint16Array((cells * cells + 4 * cells) * 6);
    const normal = new Vector3();
    const color = new Color();

    let v = 0;
    for (let r = 0; r < side; r++) {
      for (let c = 0; c < side; c++, v++) {
        const col = chunk.col + c * stride;
        const row = chunk.row + r * stride;
        const height = field.sample(col, row);
        positions.set([
          col * field.spacing - field.halfExtent, height, row * field.spacing - field.halfExtent,
        ], v * 3);
        uvs.set([positions[v * 3]!, -positions[v * 3 + 2]!], v * 2);
        field.normal(col, row, normal).toArray(normals, v * 3);
        if (colors) {
          this.colorAt!(height, normal, color);
          color.toArray(colors, v * 3);
        }
      }
    }

    let i = 0;
    for (let r = 0; r < cells; r++) {
      for (let c = 0; c < cells; c++, i += 6) {
        const nw = r * side + c;
        indices.set([nw, nw + side, nw + 1, nw + 1, nw + side, nw + side + 1], i);
      }
    }

    // A skirt hanging from the border hides cracks between levels of detail.
    const border: number[] = [];
    for (let n = 0; n < cells; n++) border.push(n);
    for (let n = 0; n < cells; n++) border.push(n * side + cells);
    for (let n = 0; n < cells; n++) border.push(cells * side + cells - n);
    for (let n = 0; n < cells; n++) border.push((cells - n) * side);
    border.forEach((top, n) => {
      const bottom = v + n;
      for (const array of [positions, normals, colors]) array?.copyWithin(bottom * 3, top * 3, top * 3 + 3);
      uvs.copyWithin(bottom * 2, top * 2, top * 2 + 2);
      positions[bottom * 3 + 1]! -= skirtDepth;
      const next = (n + 1) % border.length;
      indices.set([top, border[next]!, bottom, border[next]!, v + next, bottom], i + n * 6);
    });

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new BufferAttribute(uvs, 2));
    if (colors) geometry.setAttribute('color', new BufferAttribute(colors, 3));
    geometry.setIndex(new BufferAttribute(indices, 1));
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    chunk.mesh.geometry.dispose();
    chunk.mesh.geometry = geometry;
  }
}
