import { Mesh, Texture, type BufferGeometry, type Material, type Object3D } from 'three';

export interface ModelStats {
  triangles: number;
  /** Meshes times materials: roughly the draw calls it costs, not counting shadows. */
  draws: number;
  /** Each texture once, such as "512 x 512". */
  textures: string[];
}

/** What a model costs to draw, to compare with the budgets in the art direction. */
export function modelStats(root: Object3D): ModelStats {
  let triangles = 0;
  let draws = 0;
  const textures = new Set<Texture>();
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const geometry = object.geometry as BufferGeometry;
    triangles += (geometry.index ?? geometry.getAttribute('position')).count / 3;
    const materials = [object.material as Material | Material[]].flat();
    draws += materials.length;
    for (const material of materials) {
      for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value);
    }
  });
  const sizes = [...textures].map(({ image }) => {
    const { width = 0, height = 0 } = (image ?? {}) as { width?: number; height?: number };
    return `${width} x ${height}`;
  });
  return { triangles, draws, textures: sizes };
}
