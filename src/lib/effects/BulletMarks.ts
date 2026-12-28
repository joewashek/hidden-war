import { InstancedBufferAttribute, InstancedMesh, MeshLambertMaterial, Object3D, PlaneGeometry, Vector3 } from 'three';
import { BULLET_MARKS, markSheet } from './sheets';

export type MarkKind = (typeof BULLET_MARKS)[number];

/** Marks that bullets leave on things that don't move. The oldest goes when there are too many. */
export class BulletMarks extends InstancedMesh<PlaneGeometry, MeshLambertMaterial> {
  private readonly kinds: InstancedBufferAttribute;
  private readonly pointer = new Object3D();
  private readonly most: number;
  private next = 0;

  constructor(most = 250) {
    const geometry = new PlaneGeometry(1, 1);
    const kinds = new InstancedBufferAttribute(new Float32Array(most), 1);
    geometry.setAttribute('kind', kinds);
    const material = new MeshLambertMaterial({
      map: markSheet(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    });
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float kind;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = (uv + vec2(mod(kind, 2.0), floor(kind / 2.0))) / 2.0;');
    };
    super(geometry, material, most);
    this.kinds = kinds;
    this.most = most;
    this.count = 0;
    this.frustumCulled = false;
    this.receiveShadow = true;
  }

  /** `size` is the width of the picture in metres. */
  mark(kind: MarkKind, point: Vector3, normal: Vector3, size: number): void {
    const { pointer } = this;
    pointer.position.copy(point).addScaledVector(normal, 0.003);
    pointer.lookAt(pointer.position.clone().add(normal));
    // Wood tears along the grain; the others can lie any way round
    if (kind !== 'wood') pointer.rotateZ(Math.random() * Math.PI * 2);
    pointer.scale.setScalar(size * (0.85 + Math.random() * 0.3));
    pointer.updateMatrix();
    this.setMatrixAt(this.next, pointer.matrix);
    this.kinds.setX(this.next, BULLET_MARKS.indexOf(kind));
    this.instanceMatrix.needsUpdate = this.kinds.needsUpdate = true;
    this.count = Math.max(this.count, this.next + 1);
    this.next = (this.next + 1) % this.most;
  }

  wipe(): void {
    this.count = this.next = 0;
  }

  override dispose(): this {
    super.dispose();
    this.geometry.dispose();
    this.material.map?.dispose();
    this.material.dispose();
    this.removeFromParent();
    return this;
  }
}
