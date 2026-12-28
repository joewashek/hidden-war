import { Vector3, type PerspectiveCamera } from 'three';

/** What a camera sees, as a cone: quick to test, and a little wider than the picture. */
export class ViewCone {
  private readonly eye = new Vector3();
  private readonly along = new Vector3();
  private cos = 1;
  private sin = 0;

  /** `spare` is how far the camera may turn, in radians, before this must be set again. */
  set(camera: PerspectiveCamera, spare: number): void {
    camera.getWorldPosition(this.eye);
    camera.getWorldDirection(this.along);
    const up = Math.tan((camera.fov * Math.PI) / 360) / camera.zoom;
    const half = Math.min(Math.atan(up * Math.hypot(1, camera.aspect)) + spare, Math.PI / 2);
    this.cos = Math.cos(half);
    this.sin = Math.sin(half);
  }

  /** Whether any of a ball may be in view. */
  touches(x: number, y: number, z: number, radius: number): boolean {
    const { eye, along, cos, sin } = this;
    const [dx, dy, dz] = [x - eye.x, y - eye.y, z - eye.z];
    const ahead = dx * along.x + dy * along.y + dz * along.z;
    const aside = Math.sqrt(Math.max(dx * dx + dy * dy + dz * dz - ahead * ahead, 0));
    return aside * cos - ahead * sin <= radius;
  }
}
