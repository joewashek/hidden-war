import {
  BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, MeshBasicMaterial, Vector3,
} from 'three';
import type { Ground } from '../player/CharacterMotor';
import type { SightBlocker } from './lineOfSight';
import type { Sentry, SentryTarget } from './Sentry';

const RAYS = 72;
const STEP = 0.4;
const SPREAD = Math.PI; // as wide as the widest view angle the panel allows

/** Test aid: paints the ground where the sentry would see someone like the player. */
export class SightOverlay extends Mesh<BufferGeometry, MeshBasicMaterial> {
  private readonly points = new Float32Array((RAYS + 2) * 3);

  constructor(
    private readonly sentry: Sentry,
    private readonly ground: Ground,
    private readonly lightAt: (point: Vector3) => number,
    private readonly blocked: SightBlocker,
  ) {
    super(new BufferGeometry(), new MeshBasicMaterial({
      color: 0xff5a3c, transparent: true, opacity: 0.22, depthTest: false, depthWrite: false, side: 2, fog: false,
    }));
    this.geometry.setAttribute('position', new BufferAttribute(this.points, 3).setUsage(DynamicDrawUsage));
    this.geometry.setIndex(Array.from({ length: RAYS }, (_, i) => [0, i + 1, i + 2]).flat());
    this.frustumCulled = false;
  }

  update({ stance, speed }: Pick<SentryTarget, 'stance' | 'speed'>): void {
    const { eye, bodyYaw, headYaw, settings } = this.sentry;
    const point = new Vector3();
    const put = (index: number, x: number, z: number) =>
      this.points.set([x, this.ground.heightAt(x, z) + 0.05, z], index * 3);
    put(0, eye.x, eye.z);
    for (let ray = 0; ray <= RAYS; ray++) {
      const yaw = bodyYaw + headYaw + (ray / RAYS - 0.5) * SPREAD;
      let reach = 0;
      for (let d = STEP; d <= settings.litRange; d += STEP) {
        const x = eye.x + Math.sin(yaw) * d;
        const z = eye.z + Math.cos(yaw) * d;
        const height = { standing: 1, crouching: 0.6, prone: 0.3 }[stance];
        point.set(x, this.ground.heightAt(x, z) + height, z);
        const light = this.lightAt(point);
        if (d > this.sentry.sightRange({ light, stance, speed }) || !this.sentry.inView(x, z, light)
          || this.blocked(eye, point)) break;
        reach = d;
      }
      put(ray + 1, eye.x + Math.sin(yaw) * reach, eye.z + Math.cos(yaw) * reach);
    }
    this.geometry.getAttribute('position').needsUpdate = true;
  }
}
