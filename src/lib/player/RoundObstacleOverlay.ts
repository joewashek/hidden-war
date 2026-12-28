import { Color, CylinderGeometry, InstancedMesh, Matrix4, MeshBasicMaterial, Quaternion, Vector3 } from 'three';
import type { RoundObstacle } from './roundObstacles';

const SOLID = new Color(0xff4030);
const SLOW = new Color(0xffd040);
const MOST = 600;

/** Test aid: shows the cylinders around the viewer. Red ones stop the player, yellow ones slow them down. */
export class RoundObstacleOverlay extends InstancedMesh<CylinderGeometry, MeshBasicMaterial> {
  private readonly last = new Vector3(Infinity, 0, 0);

  constructor(private readonly obstacles: readonly RoundObstacle[], private readonly reach = 40) {
    super(new CylinderGeometry(1, 1, 1, 12), new MeshBasicMaterial({ transparent: true, opacity: 0.45, depthWrite: false, fog: false }), MOST);
    this.frustumCulled = false;
    this.setColorAt(0, SOLID);
  }

  update(eye: Vector3): void {
    if (!this.visible || this.last.distanceTo(eye) < 2) return;
    this.last.copy(eye);
    const matrix = new Matrix4();
    const upright = new Quaternion();
    this.count = 0;
    for (const { x, z, radius, bottom, top, slowsTo } of this.obstacles) {
      if (this.count === MOST) break;
      if (Math.hypot(x - eye.x, z - eye.z) > this.reach) continue;
      const height = Math.min(top - bottom, 3); // tall trunks would only be in the way
      this.setMatrixAt(this.count, matrix.compose(new Vector3(x, bottom + height / 2, z), upright, new Vector3(radius, height, radius)));
      this.setColorAt(this.count, slowsTo === undefined ? SOLID : SLOW);
      this.count++;
    }
    this.instanceMatrix.needsUpdate = true;
    this.instanceColor!.needsUpdate = true;
  }

  override dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    super.dispose();
  }
}
