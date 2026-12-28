import { ClampToEdgeWrapping, InstancedBufferAttribute, InstancedMesh, MeshLambertMaterial, Object3D, PlaneGeometry, type Texture, type Vector3 } from 'three';

/** The pictures on the sheet that tools/build-textures.py paints, from the bottom left. */
export const DECALS = ['grime', 'grime-short', 'damp', 'crack', 'cracks', 'rust', 'soot', 'oil', 'flaked', 'splash', 'dirt', 'drift'] as const;
export type DecalKind = (typeof DECALS)[number];

export interface Decal {
  kind: DecalKind;
  /** Its middle, on the surface. */
  at: Vector3;
  /** Away from the surface. On a wall the picture stands upright. */
  normal: Vector3;
  width: number;
  height?: number;
  /** Radians around the normal. */
  turn?: number;
  mirrored?: boolean;
}

const ACROSS = 4;

/** Stains, cracks and other things lying flat on walls and floors, drawn together. The sheet is not disposed of. */
export class Decals extends InstancedMesh<PlaneGeometry, MeshLambertMaterial> {
  constructor(sheet: Texture, decals: readonly Decal[]) {
    sheet.wrapS = sheet.wrapT = ClampToEdgeWrapping;
    const geometry = new PlaneGeometry(1, 1);
    const cells = new Float32Array(decals.length * 3);
    const material = new MeshLambertMaterial({
      map: sheet, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
    });
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 cell;')
        // Just inside its own picture, or the next one would shine through at the edges
        .replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv = (cell.xy + mix(vec2(0.012), vec2(0.988), vec2(cell.z > 0.5 ? 1.0 - uv.x : uv.x, uv.y))) / ${ACROSS}.0;`);
    };
    material.customProgramCacheKey = () => 'decals';
    super(geometry, material, decals.length);
    const pointer = new Object3D();
    decals.forEach(({ kind, at, normal, width, height = width, turn = 0, mirrored = false }, i) => {
      const cell = DECALS.indexOf(kind);
      cells.set([cell % ACROSS, Math.floor(cell / ACROSS), mirrored ? 1 : 0], i * 3);
      pointer.position.copy(at).addScaledVector(normal, 0.004);
      pointer.lookAt(pointer.position.clone().add(normal));
      pointer.rotateZ(turn);
      pointer.scale.set(width, height, 1);
      pointer.updateMatrix();
      this.setMatrixAt(i, pointer.matrix);
    });
    geometry.setAttribute('cell', new InstancedBufferAttribute(cells, 3));
    this.receiveShadow = true;
    this.computeBoundingSphere();
  }
}
