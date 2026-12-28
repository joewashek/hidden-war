import { InstancedBufferAttribute, InstancedMesh, MeshLambertMaterial, Object3D, PlaneGeometry, type Texture, type Vector3 } from 'three';

/** Flat marks from a sheet of 2 x 2 pictures, on things that don't move. The oldest goes when there are too many. */
export class SheetMarks extends InstancedMesh<PlaneGeometry, MeshLambertMaterial> {
  private readonly kinds: InstancedBufferAttribute;
  private readonly pointer = new Object3D();
  private readonly most: number;
  private next = 0;

  /** Owns the sheet. */
  constructor(sheet: Texture, most = 250) {
    const geometry = new PlaneGeometry(1, 1);
    const kinds = new InstancedBufferAttribute(new Float32Array(most), 1);
    geometry.setAttribute('kind', kinds);
    const material = new MeshLambertMaterial({
      map: sheet, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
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

  /** `size` is the width of the picture in metres, and `turned` lets it lie any way round. */
  stamp(picture: number, point: Vector3, normal: Vector3, size: number, turned = true): void {
    const { pointer } = this;
    pointer.position.copy(point).addScaledVector(normal, 0.003);
    pointer.lookAt(pointer.position.clone().add(normal));
    if (turned) pointer.rotateZ(Math.random() * Math.PI * 2);
    pointer.scale.setScalar(size * (0.85 + Math.random() * 0.3));
    pointer.updateMatrix();
    this.setMatrixAt(this.next, pointer.matrix);
    this.kinds.setX(this.next, picture);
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
