import {
  DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshLambertMaterial, NoColorSpace, PlaneGeometry, Vector3, type Texture,
} from 'three';
import { paintTexture, tileFbm } from '../textures/proceduralTexture';

export interface PrintShape {
  /** Metres that the picture covers. */
  width: number;
  length: number;
  /** Depth at a point in metres from the middle, +y towards the toe: 1 is pressed flat, below 0 is thrown up. */
  depthAt(x: number, y: number): number;
}

export interface SnowPrintsOptions {
  ground: { heightAt(x: number, z: number): number };
  shape: PrintShape;
  /** The oldest print goes when there are more. */
  most?: number;
}

const ramp = (low: number, high: number, x: number) => {
  const t = Math.min(Math.max((x - low) / (high - low), 0), 1);
  return t * t * (3 - 2 * t);
};
/** Metres outside an ellipse, about. Negative inside. */
const ellipse = (x: number, y: number, middleY: number, halfWidth: number, halfLength: number) =>
  (Math.hypot(x / halfWidth, (y - middleY) / halfLength) - 1) * Math.min(halfWidth, halfLength);

/** A right boot with a ribbed sole and a separate heel. */
export const BOOT: PrintShape = {
  width: 0.24,
  length: 0.46,
  depthAt(x, y) {
    const outside = Math.min(
      ellipse(x - 0.006, y, 0.05, 0.054, 0.108), ellipse(x + 0.002, y, -0.105, 0.04, 0.052), ellipse(x + 0.004, y, -0.05, 0.034, 0.075),
    );
    const heel = y < -0.062 ? 1 : 0.86;
    const ribs = Math.sin((y * Math.PI * 2) / 0.021) * 0.1;
    return ramp(0.007, -0.007, outside) * (heel + ribs) - ramp(0.045, 0.01, outside) * ramp(-0.004, 0.01, outside) * 0.45;
  },
};

/** The trough that someone leaves who crawls. */
export const CRAWL: PrintShape = {
  width: 1,
  length: 1.3,
  depthAt: (x, y) => (ramp(0.3, 0.16, Math.abs(x)) * 0.72 - ramp(0.46, 0.34, Math.abs(x)) * ramp(0.24, 0.34, Math.abs(x)) * 0.3) * ramp(0.65, 0.25, Math.abs(y)),
};

/** Prints pressed into snow. They fill up as more snow falls. */
export class SnowPrints extends InstancedMesh<PlaneGeometry, MeshLambertMaterial> {
  private readonly ground: SnowPrintsOptions['ground'];
  /** Per print: how much snow had fallen when it was made, and which foot. */
  private readonly made: InstancedBufferAttribute;
  private readonly most: number;
  private readonly fallen = { value: 0 };
  private readonly length: number;
  private next = 0;

  constructor({ ground, shape, most = 1000 }: SnowPrintsOptions) {
    const { width, length } = shape;
    const depth = (u: number, v: number) => {
      const crumble = tileFbm(u, v, 14, 3, 31) - 0.5;
      const x = (u - 0.5) * width + crumble * width * 0.05;
      return { depth: shape.depthAt(x, (v - 0.5) * length + crumble * width * 0.05), crumble };
    };
    const map = paintTexture(128, (u, v) => {
      const { depth: d, crumble } = depth(u, v);
      const tone = 0.95 - Math.max(d, 0) * 0.25 + crumble * 0.1;
      return [tone * 0.86, tone * 0.92, tone, Math.min(Math.abs(d) * 1.15, 0.95)];
    });
    const bumpMap = paintTexture(128, (u, v) => {
      const { depth: d, crumble } = depth(u, v);
      const height = 0.65 - d * 0.5 + crumble * 0.12;
      return [height, height, height];
    });
    bumpMap.colorSpace = NoColorSpace;
    const geometry = new PlaneGeometry(width, length).rotateX(-Math.PI / 2); // the toe towards -z
    const made = new InstancedBufferAttribute(new Float32Array(most * 2), 2);
    geometry.setAttribute('made', made);
    const material = new MeshLambertMaterial({
      map, bumpMap, bumpScale: 1.6, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -30,
    });
    super(geometry, material, most);
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uFallen = this.fallen;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 made;\nuniform float uFallen;\nvarying float vLeft;')
        .replace('#include <uv_vertex>', /* glsl */ `
          #include <uv_vertex>
          vLeft = clamp(1.0 - (uFallen - made.x), 0.0, 1.0);
          vMapUv.x = 0.5 + (vMapUv.x - 0.5) * made.y;
          vBumpMapUv = vMapUv;
        `);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vLeft;')
        .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a *= vLeft;');
    };
    this.ground = ground;
    this.length = length;
    this.made = made;
    this.most = most;
    this.count = 0;
    this.instanceMatrix.setUsage(DynamicDrawUsage);
    this.frustumCulled = false;
    this.receiveShadow = true;
    this.name = 'snow prints';
  }

  /** Presses one in. `heading` is where the toe points, in radians: 0 is -z, and it grows to the left. */
  press(x: number, z: number, heading: number, foot: 'left' | 'right' = 'right'): void {
    const { ground } = this;
    const reach = this.length / 2;
    const up = new Vector3(
      ground.heightAt(x - reach, z) - ground.heightAt(x + reach, z), 2 * reach, ground.heightAt(x, z - reach) - ground.heightAt(x, z + reach),
    ).normalize();
    const toe = new Vector3(-Math.sin(heading), 0, -Math.cos(heading)).projectOnPlane(up).normalize();
    const place = new Matrix4().makeBasis(new Vector3().crossVectors(toe, up), up, toe.negate());
    place.setPosition(x, ground.heightAt(x, z) + this.length * 0.02, z);
    const i = this.next;
    this.setMatrixAt(i, place);
    this.instanceMatrix.addUpdateRange(i * 16, 16);
    this.instanceMatrix.needsUpdate = true;
    this.made.setXY(i, this.fallen.value, foot === 'right' ? 1 : -1);
    this.made.addUpdateRange(i * 2, 2);
    this.made.needsUpdate = true;
    this.next = (i + 1) % this.most;
    this.count = Math.max(this.count, i + 1);
  }

  /** `filling` is the share of a print that new snow fills per second. */
  update(delta: number, filling: number): void {
    this.fallen.value += delta * filling;
  }

  wipe(): void {
    this.count = this.next = 0;
  }

  override dispose(): this {
    super.dispose();
    this.geometry.dispose();
    for (const texture of [this.material.map, this.material.bumpMap] as (Texture | null)[]) texture?.dispose();
    this.material.dispose();
    this.removeFromParent();
    return this;
  }
}
