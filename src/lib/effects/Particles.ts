import {
  AdditiveBlending, Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicMaterial, MeshLambertMaterial,
  NormalBlending, PlaneGeometry, Vector3, type Texture,
} from 'three';

export interface ParticlesOptions {
  /** A square sheet of pictures. Not disposed. */
  sheet: Texture;
  /** Pictures along each side of the sheet, counted from the bottom left. */
  grid?: number;
  /** Never more than this many at once: the one nearest its end makes way. */
  most?: number;
  /** Takes the light of the scene, as smoke does. Fire and sparks shine by themselves. */
  lit?: boolean;
}

/** One picture that always faces the camera. Sizes in metres, times in seconds, angles in radians. */
export interface Particle {
  position: Vector3;
  velocity?: Vector3;
  life: number;
  /** At the start and at the end. */
  size: readonly [number, number];
  color?: Color;
  opacity?: number;
  /** Shares of its life over which it appears and disappears. */
  fadeIn?: number;
  fadeOut?: number;
  /** Metres per second squared, downwards. Negative rises. */
  gravity?: number;
  /** How quickly the air stops it: about the share of its speed lost per second. */
  drag?: number;
  angle?: number;
  spin?: number;
  /** The picture to show, and how many after it to run through during its life. */
  frame?: number;
  frames?: number;
  /** Draws it out along its way, by the distance it covers in this many seconds. */
  stretch?: number;
  /** Disappears at this height. */
  floor?: number;
}

type Live = Required<Omit<Particle, 'position' | 'velocity' | 'color'>> & {
  x: number; y: number; z: number; vx: number; vy: number; vz: number; r: number; g: number; b: number; age: number;
};

/** Many small pictures drawn in one go, the way games of the early 2000s did smoke, sparks and dust. */
export class Particles extends Mesh<InstancedBufferGeometry, MeshBasicMaterial | MeshLambertMaterial> {
  private readonly live: Live[] = [];
  private readonly most: number;
  private readonly buffers: Record<'place' | 'look' | 'way' | 'tint', InstancedBufferAttribute>;

  constructor({ sheet, grid = 1, most = 200, lit = false }: ParticlesOptions) {
    const geometry = new InstancedBufferGeometry();
    const plane = new PlaneGeometry(1, 1);
    geometry.index = plane.index;
    for (const name of ['position', 'normal', 'uv'] as const) geometry.setAttribute(name, plane.getAttribute(name));
    const buffer = (name: string, size: number) => {
      const attribute = new InstancedBufferAttribute(new Float32Array(most * size), size);
      attribute.setUsage(DynamicDrawUsage);
      geometry.setAttribute(name, attribute);
      return attribute;
    };
    const buffers = { place: buffer('place', 3), look: buffer('look', 4), way: buffer('way', 4), tint: buffer('tint', 3) };
    geometry.instanceCount = 0;
    const settings = { map: sheet, transparent: true, depthWrite: false, blending: lit ? NormalBlending : AdditiveBlending };
    const material = lit ? new MeshLambertMaterial(settings) : new MeshBasicMaterial(settings);
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', /* glsl */ `
          #include <common>
          attribute vec3 place, tint;
          attribute vec4 look, way; // size, angle, picture, opacity; velocity, stretch
          varying vec4 vTint;
        `)
        .replace('#include <uv_vertex>', /* glsl */ `
          #include <uv_vertex>
          vMapUv = (uv + vec2(mod(look.z, ${grid.toFixed(1)}), floor(look.z / ${grid.toFixed(1)}))) / ${grid.toFixed(1)};
        `)
        // Rounded, and lit mostly from above
        .replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal = normalize(mat3(viewMatrix) * vec3(0.0, 0.6, 0.0) + vec3(position.xy * 0.9, 0.6));')
        .replace('#include <project_vertex>', /* glsl */ `
          vec4 mvPosition = viewMatrix * vec4(place, 1.0);
          vec3 course = mat3(viewMatrix) * way.xyz;
          float speed = length(course.xy);
          vec2 along = vec2(-sin(look.y), cos(look.y));
          float longer = 0.0;
          if (way.w > 0.0 && speed > 0.0001) {
            along = course.xy / speed;
            longer = speed * way.w;
          }
          mvPosition.xy += vec2(along.y, -along.x) * position.x * look.x + along * position.y * (look.x + longer);
          vTint = vec4(tint, look.w * smoothstep(0.08, 0.4, -mvPosition.z));
          gl_Position = projectionMatrix * mvPosition;
        `);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec4 vTint;')
        .replace('#include <color_fragment>', 'diffuseColor *= vTint;')
        // A light right beside smoke would burn it out to white
        .replace('#include <opaque_fragment>', `${lit ? 'outgoingLight *= min(1.0, 0.55 / max(max(outgoingLight.r, outgoingLight.g), max(outgoingLight.b, 0.001)));' : ''}\n#include <opaque_fragment>`);
    };
    material.customProgramCacheKey = () => `particles ${grid} ${lit}`;
    super(geometry, material);
    this.buffers = buffers;
    this.most = most;
    this.frustumCulled = false;
    this.renderOrder = lit ? 10 : 11;
  }

  /** How many there are now. */
  get alive(): number {
    return this.live.length;
  }

  emit(particle: Particle): void {
    const { position, velocity, color, ...rest } = particle;
    const one: Live = {
      opacity: 1, fadeIn: 0, fadeOut: 0.5, gravity: 0, drag: 0, angle: Math.random() * Math.PI * 2, spin: 0, frame: 0, frames: 0, stretch: 0,
      floor: -Infinity, ...rest,
      x: position.x, y: position.y, z: position.z, vx: velocity?.x ?? 0, vy: velocity?.y ?? 0, vz: velocity?.z ?? 0,
      r: color?.r ?? 1, g: color?.g ?? 1, b: color?.b ?? 1, age: 0,
    };
    if (this.live.length < this.most) {
      this.live.push(one);
      return;
    }
    let oldest = 0;
    this.live.forEach((other, i) => {
      if (other.age / other.life > this.live[oldest]!.age / this.live[oldest]!.life) oldest = i;
    });
    this.live[oldest] = one;
  }

  /** `wind` carries along whatever the air stops. */
  update(delta: number, wind?: Vector3): void {
    const { live, buffers } = this;
    let kept = 0;
    for (const one of live) {
      one.age += delta;
      if (one.age >= one.life || one.y < one.floor) continue;
      const slower = 1 - Math.exp(-one.drag * delta);
      one.vx += ((wind?.x ?? 0) - one.vx) * slower;
      one.vy += (0 - one.vy) * slower - one.gravity * delta;
      one.vz += ((wind?.z ?? 0) - one.vz) * slower;
      one.x += one.vx * delta;
      one.y += one.vy * delta;
      one.z += one.vz * delta;
      one.angle += one.spin * delta;
      const t = one.age / one.life;
      const seen = Math.min(one.fadeIn > 0 ? t / one.fadeIn : 1, one.fadeOut > 0 ? (1 - t) / one.fadeOut : 1, 1);
      buffers.place.setXYZ(kept, one.x, one.y, one.z);
      // Grows fast at first, as a puff does
      buffers.look.setXYZW(kept, one.size[0] + (one.size[1] - one.size[0]) * Math.sqrt(t), one.angle, one.frame + Math.floor(t * one.frames), one.opacity * seen);
      buffers.way.setXYZW(kept, one.vx, one.vy, one.vz, one.stretch);
      buffers.tint.setXYZ(kept, one.r, one.g, one.b);
      live[kept++] = one;
    }
    live.length = kept;
    this.geometry.instanceCount = kept;
    this.visible = kept > 0;
    for (const attribute of Object.values(buffers)) attribute.needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.removeFromParent();
  }
}
