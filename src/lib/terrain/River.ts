import {
  BufferAttribute, BufferGeometry, Color, DataTexture, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshPhongMaterial, RedFormat,
  RepeatWrapping, type Texture,
} from 'three';
import { LUMPS } from '../textures/glslNoise';
import { tileFbm } from '../textures/proceduralTexture';

export interface RiverPoint {
  x: number;
  z: number;
  /** Height of the water. */
  level: number;
  /** Metres from the start. */
  along: number;
  /** Metres from the middle to the edge. */
  half: number;
  /** 0 where it is calm and 1 in rapids, going by how steep the bed is. */
  rush: number;
}

export interface RiverOptions {
  /** From riverCourse. The ground needs a channel for it: HeightField.withChannel. */
  course: readonly RiverPoint[];
  snow: Texture;
  snowSize?: number;
}

export const RIVER_STEP = 4;
const STEP = RIVER_STEP; // metres between cross-sections
const ACROSS = 10; // parts from side to side
const UNDER = 1.3; // metres that the ice runs on under the snow of the banks
const CELL = 16;
const ICE_ABOVE = 0.13; // metres above the water
const CALM = 0.02; // metres down per metre along: still quiet
const RAPID = 0.08; // and all white water
const EVEN = 6; // steps to each side over which that is measured, as the bed drops in small jumps
const WIDE = 24; // metres that the ice pattern covers across, and along before it repeats
const LONG = 96;
const OPEN = 0.55; // above this the pattern is open water
const WET = 0.36; // and from here on water runs over the ice

/** 0 is snow on ice, 1 is the middle of a hole in it. A winding channel stays open for most of the way. */
function pattern(across: number, along: number): number {
  const v = along / LONG;
  const channel = Math.sin(v * Math.PI * 2) * 1.1 + Math.sin(v * Math.PI * 6 + 1) * 0.6;
  return 0.69 - Math.abs(across - channel) * 0.15 + (tileFbm(across / WIDE + 0.5, v, 6, 4, 71) - 0.5) * 1.1;
}

/** Evenly spaced points along a line of [x, z, height of the ground], from the top down. Every RIVER_STEP metres. */
export function riverCourse(points: readonly (readonly [number, number, number])[], halfWidth: number): RiverPoint[] {
  const course: RiverPoint[] = [];
  let along = 0;
  let next = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const [ax, az, ay] = points[i]!;
    const [bx, bz, by] = points[i + 1]!;
    const length = Math.hypot(bx - ax, bz - az);
    for (; next <= along + length; next += STEP) {
      const t = (next - along) / length;
      const half = halfWidth * (1 + 0.16 * Math.sin(next / 17) + 0.1 * Math.sin(next / 7.3));
      course.push({ x: ax + (bx - ax) * t, z: az + (bz - az) * t, level: ay + (by - ay) * t, along: next, half, rush: 0 });
    }
    along += length;
  }
  // The heights drop in small jumps, so even them out
  const raw = course.map(({ level }) => level);
  course.forEach((point, i) => {
    const around = raw.slice(Math.max(i - 3, 0), i + 4);
    point.level = around.reduce((sum, level) => sum + level, 0) / around.length;
  });
  course.forEach((point, i) => {
    const above = course[Math.max(i - EVEN, 0)]!;
    const below = course[Math.min(i + EVEN, course.length - 1)]!;
    point.rush = Math.min(Math.max(((above.level - below.level) / (below.along - above.along) - CALM) / (RAPID - CALM), 0), 1);
  });
  return course;
}

/** A half-frozen river: running water with shelves of ice along it, and snow on the ice. It lies in a channel in the ground. */
export class River extends Group {
  /** The middle of the river. */
  readonly course: readonly RiverPoint[];
  private readonly cells = new Map<string, number[]>();
  private readonly ice: DataTexture;
  private readonly time = { value: 0 };
  private readonly sky = { value: new Color() };

  constructor({ course, snow, snowSize = 6 }: RiverOptions) {
    super();
    this.course = course;
    course.forEach((point, i) => {
      const key = `${Math.floor(point.x / CELL)} ${Math.floor(point.z / CELL)}`;
      const cell = this.cells.get(key);
      if (cell) cell.push(i);
      else this.cells.set(key, [i]);
    });

    const [w, h] = [128, 512];
    const data = new Uint8Array(w * h);
    for (let row = 0, i = 0; row < h; row++) {
      for (let column = 0; column < w; column++, i++) data[i] = Math.min(Math.max(pattern(((column + 0.5) / w - 0.5) * WIDE, ((row + 0.5) / h) * LONG), 0), 1) * 255;
    }
    this.ice = new DataTexture(data, w, h, RedFormat);
    this.ice.wrapS = this.ice.wrapT = RepeatWrapping;
    this.ice.magFilter = LinearFilter;
    this.ice.minFilter = LinearMipmapLinearFilter;
    this.ice.generateMipmaps = true;
    this.ice.needsUpdate = true;

    const water = new Mesh(this.ribbon(0), this.surface(false, snow, snowSize));
    const shelf = new Mesh(this.ribbon(ICE_ABOVE), this.surface(true, snow, snowSize));
    water.receiveShadow = shelf.receiveShadow = true;
    this.add(water, shelf);
  }

  /** Metres from the middle of the river, or Infinity when it is more than about 16 m off. */
  distanceTo(x: number, z: number): number {
    const found = this.find(x, z);
    return found ? Math.abs(found.across) : Infinity;
  }

  /** Height of the ice, or of nothing where the water is open or the river isn't here. */
  iceAt(x: number, z: number): number {
    const found = this.find(x, z);
    return found && Math.abs(found.across) < found.half + UNDER && !this.isOpen(found) ? found.level + ICE_ABOVE : -Infinity;
  }

  /** True on open water and on wet or bare ice, where no snow lies. */
  isBare(x: number, z: number): boolean {
    const found = this.find(x, z);
    return found !== undefined && Math.abs(found.across) < found.half && pattern(found.across, found.along) > WET - 0.03;
  }

  /** True in open water, for someone whose feet are at this height. */
  inWater(x: number, y: number, z: number): boolean {
    const found = this.find(x, z);
    return found !== undefined && y < found.level && Math.abs(found.across) < found.half && this.isOpen(found);
  }

  /** `sky` is what the water reflects. */
  update(delta: number, sky: Color): void {
    this.time.value = (this.time.value + delta) % 1000;
    this.sky.value.copy(sky);
  }

  dispose(): void {
    for (const child of this.children as Mesh<BufferGeometry, MeshPhongMaterial>[]) {
      child.geometry.dispose();
      child.material.dispose();
    }
    this.ice.dispose();
    this.removeFromParent();
  }

  private isOpen({ across, along }: { across: number; along: number }): boolean {
    return pattern(across, along) > OPEN;
  }

  /** Unit vector to the right of the current. */
  private across(i: number): [number, number] {
    const a = this.course[Math.max(i - 1, 0)]!;
    const b = this.course[Math.min(i + 1, this.course.length - 1)]!;
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    return [-(b.z - a.z) / length, (b.x - a.x) / length];
  }

  private find(x: number, z: number): { across: number; along: number; level: number; half: number } | undefined {
    let best = -1;
    let away = Infinity;
    const [cx, cz] = [Math.floor(x / CELL), Math.floor(z / CELL)];
    for (let i = cx - 1; i <= cx + 1; i++) {
      for (let j = cz - 1; j <= cz + 1; j++) {
        for (const k of this.cells.get(`${i} ${j}`) ?? []) {
          const distance = (this.course[k]!.x - x) ** 2 + (this.course[k]!.z - z) ** 2;
          if (distance < away) [best, away] = [k, distance];
        }
      }
    }
    if (best < 0) return undefined;
    const point = this.course[best]!;
    const [dx, dz] = this.across(best);
    const across = (x - point.x) * dx + (z - point.z) * dz;
    const ahead = (x - point.x) * dz - (z - point.z) * dx;
    if (Math.abs(ahead) > STEP * 2) return undefined;
    const other = this.course[Math.min(Math.max(best + Math.sign(ahead), 0), this.course.length - 1)]!;
    return { across, half: point.half, along: point.along + ahead, level: point.level + (other.level - point.level) * Math.min(Math.abs(ahead) / STEP, 1) };
  }

  private ribbon(above: number): BufferGeometry {
    const { course } = this;
    const position = new Float32Array(course.length * (ACROSS + 1) * 3);
    const uv = new Float32Array(course.length * (ACROSS + 1) * 2);
    const rushes = new Float32Array(course.length * (ACROSS + 1));
    const index: number[] = [];
    course.forEach(({ x, z, level, along, half, rush }, i) => {
      const [dx, dz] = this.across(i);
      for (let k = 0; k <= ACROSS; k++) {
        const v = i * (ACROSS + 1) + k;
        const s = (half + UNDER) * ((2 * k) / ACROSS - 1);
        // The outer edges dip under the snow
        position.set([x + dx * s, level + above - (k === 0 || k === ACROSS ? 0.7 : 0), z + dz * s], v * 3);
        uv.set([s, along], v * 2);
        rushes[v] = rush;
        if (i > 0 && k > 0) index.push(v - ACROSS - 2, v - ACROSS - 1, v - 1, v - 1, v - ACROSS - 1, v);
      }
    });
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(position, 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(position.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    geometry.setAttribute('uv', new BufferAttribute(uv, 2));
    geometry.setAttribute('rush', new BufferAttribute(rushes, 1));
    geometry.setIndex(index);
    return geometry;
  }

  private surface(frozen: boolean, snow: Texture, snowSize: number): MeshPhongMaterial {
    const material = new MeshPhongMaterial({ specular: 0x6c757d, shininess: 45 });
    material.defines = { USE_UV: '' };
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { uTime: this.time, uSky: this.sky, uIce: { value: this.ice }, uSnowMap: { value: snow } });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float rush;\nvarying float vRush;\nvarying vec3 vPlace;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlace = position;\nvRush = rush;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', /* glsl */ `
          #include <common>
          varying vec3 vPlace;
          varying float vRush;
          uniform sampler2D uIce, uSnowMap;
          uniform float uTime;
          uniform vec3 uSky;
          ${LUMPS}
          // Waves without the square cells that lumps() shows when it shines
          float swell(vec2 at) {
            vec2 cell = floor(at), t = fract(at);
            vec2 s = t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
            #define PUSH(o) dot(vec2(cos(dice(cell + o) * 6.283), sin(dice(cell + o) * 6.283)), t - o)
            return mix(mix(PUSH(vec2(0, 0)), PUSH(vec2(1, 0)), s.x), mix(PUSH(vec2(0, 1)), PUSH(vec2(1, 1)), s.x), s.y);
          }
          // Ripples drawn out along the current
          float ripple(vec2 at) {
            at.x += swell(vec2(at.x * 0.5, at.y * 0.35 - uTime * 0.4)) * 0.9;
            return 0.5 + swell(vec2(at.x * 1.9 + at.y * 0.3, at.y * 0.9 - uTime * 1.4)) * 0.55
              + swell(vec2(at.x * 4.1 - at.y * 0.9, at.y * 1.9 - uTime * 2.7)) * 0.34
              + swell(vec2(at.x * 8.3 + at.y * 1.7, at.y * 4.2 - uTime * 5.0)) * 0.18
              // Rapids: short, steep and fast
              + swell(vec2(at.x * 2.7 + at.y * 0.4, at.y * 1.5 - uTime * 5.5)) * 0.5 * vRush;
          }
        `)
        .replace('#include <map_fragment>', /* glsl */ `
          float open = texture2D(uIce, vec2(vUv.x / ${WIDE.toFixed(1)} + 0.5, vUv.y / ${LONG.toFixed(1)})).r;
          open += (lumps(vUv * 3.0) - 0.5) * 0.03;
          // Ripples too small to see would only glitter
          float calm = 1.0 - smoothstep(0.05, 0.35, length(fwidth(vUv)));
          float wave = mix(0.5, ripple(vUv), calm);
          float slopeX = (ripple(vUv + vec2(0.08, 0.0)) - ripple(vUv)) / 0.08 * calm;
          float slopeY = (ripple(vUv + vec2(0.0, 0.08)) - ripple(vUv)) / 0.08 * calm;
          ${frozen ? /* glsl */ `
            if (open > ${OPEN.toFixed(2)}) discard;
            float wet = smoothstep(${(WET - 0.05).toFixed(2)}, ${(WET + 0.05).toFixed(2)}, open);
            vec3 ice = mix(vec3(0.30, 0.38, 0.43), vec3(0.16, 0.22, 0.26), lumps(vUv * 0.8) * 0.7 + wave * 0.3);
            // The broken edge of the shelf
            ice = mix(ice, vec3(0.52, 0.62, 0.68), smoothstep(${(OPEN - 0.05).toFixed(2)}, ${(OPEN - 0.012).toFixed(3)}, open) * 0.8);
            diffuseColor.rgb = mix(texture2D(uSnowMap, vPlace.xz / ${snowSize.toFixed(1)}).rgb, ice, wet);
          ` : /* glsl */ `
            float wet = 1.0;
            diffuseColor.rgb = vec3(0.012, 0.020, 0.024);
            // White water, and the shadow under the edge of the ice
            float froth = smoothstep(0.35, 0.75, lumps(vec2(vUv.x * 9.0, vUv.y * 3.5 - uTime * 6.0)) * 0.6 + lumps(vec2(vUv.x * 21.0, vUv.y * 9.0 - uTime * 15.0)) * 0.4);
            diffuseColor.rgb += vec3(0.42, 0.46, 0.48) * froth * smoothstep(0.72 - vRush * 0.12, 0.95 - vRush * 0.1, wave) * smoothstep(0.57 - vRush * 0.02, 0.72 - vRush * 0.1, open) * (0.8 + vRush * 0.4);
            diffuseColor.rgb *= smoothstep(${(OPEN - 0.02).toFixed(2)}, ${(OPEN + 0.05).toFixed(2)}, open);
          `}
        `)
        .replace('#include <normal_fragment_maps>', /* glsl */ `
          #include <normal_fragment_maps>
          float choppy = ${frozen ? '0.04' : '0.09'} * wet;
          normal = normalize((viewMatrix * vec4(-slopeX * choppy, 1.0, -slopeY * choppy, 0.0)).xyz);
        `)
        .replace('#include <specularmap_fragment>', 'float specularStrength = wet * calm;')
        .replace('#include <opaque_fragment>', /* glsl */ `
          float glance = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), ${frozen ? '4.0' : '3.0'});
          outgoingLight = mix(outgoingLight, uSky, clamp(0.04 + glance * ${frozen ? '0.55' : '0.85'}, 0.0, 1.0) * wet);
          #include <opaque_fragment>
        `);
    };
    material.customProgramCacheKey = () => `river ${frozen}`;
    return material;
  }
}
