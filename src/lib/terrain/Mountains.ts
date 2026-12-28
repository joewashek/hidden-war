import { BufferAttribute, BufferGeometry, Color, Mesh, MeshLambertMaterial, Vector3 } from 'three';
import { LUMPS } from '../textures/glslNoise';
import type { HeightField } from './HeightField';

export interface MountainsOptions {
  /** Half the side of the square in the middle that detailed terrain covers. */
  hole: number;
  /** Colours a point from its height and normal. */
  colorAt(height: number, normal: Vector3, target: Color, x: number, z: number): void;
  /** From the inside out: every `stride`-th sample up to `reach` metres from the middle. */
  rings?: { stride: number; reach: number }[];
}

const DEFAULT_RINGS = [{ stride: 1, reach: 6000 }, { stride: 2, reach: 12000 }, { stride: 4, reach: Infinity }];
const FARTHEST = 40000; // metres

/**
 * Mountains in the distance, around the terrain that people walk on. Drawn before everything else and always behind
 * it, so the viewer has to stay inside the hole. Needs a linear `Fog`, and a camera whose `far` reaches them.
 */
export class Mountains extends Mesh<BufferGeometry, MeshLambertMaterial> {
  constructor(field: HeightField, { hole, colorAt, rings = DEFAULT_RINGS }: MountainsOptions) {
    const positions: number[] = [];
    const normals: number[] = [];
    const colors: number[] = [];
    const index: number[] = [];
    const normal = new Vector3();
    const color = new Color();
    const middle = (field.size - 1) / 2;
    let inner = hole;
    for (const { stride, reach } of rings) {
      const step = stride * field.spacing;
      const cells = Math.floor(Math.min(reach, field.halfExtent) / step);
      const outer = cells * step;
      const known = new Map<number, number>();
      const add = (c: number, r: number) => {
        const key = (r + cells) * (2 * cells + 1) + c + cells;
        let v = known.get(key);
        if (v !== undefined) return v;
        v = positions.length / 3;
        known.set(key, v);
        const [x, z] = [c * step, r * step];
        const height = field.sample(middle + c * stride, middle + r * stride);
        // Reaches in under what lies inside it, so that no gap shows
        const under = Math.max(Math.abs(x), Math.abs(z)) < inner ? step * 0.4 : 0;
        positions.push(x, height - under, z);
        field.normal(middle + c * stride, middle + r * stride, normal);
        normals.push(normal.x, normal.y, normal.z);
        colorAt(height, normal, color, x, z);
        colors.push(color.r, color.g, color.b);
        return v;
      };
      for (let r = -cells; r < cells; r++) {
        for (let c = -cells; c < cells; c++) {
          const far = Math.max(Math.abs(c + 0.5), Math.abs(r + 0.5)) * step + step / 2;
          if (far <= inner - step) continue;
          const [nw, ne, sw, se] = [add(c, r), add(c + 1, r), add(c, r + 1), add(c + 1, r + 1)];
          index.push(nw, sw, ne, ne, sw, se);
        }
      }
      inner = outer;
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
    geometry.setIndex(index);
    const material = new MeshLambertMaterial({ vertexColors: true });
    material.onBeforeCompile = (shader) => {
      // Even steps of depth: the usual ones are far too coarse out here
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vPlace;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlace = position;')
        .replace('#include <fog_vertex>', /* glsl */ `
        #include <fog_vertex>
        gl_Position.z = (-mvPosition.z / ${FARTHEST.toFixed(1)} * 2.0 - 1.0) * gl_Position.w;
      `);
      // Goes on from the straight-line fog of nearer things, but never quite closes
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vPlace;\n${LUMPS}`)
        .replace('#include <color_fragment>', /* glsl */ `
          #include <color_fragment>
          // Trees and rocks too small for the shape: dark places are speckled with snow, white ones hardly
          vec2 spot = vPlace.xz + vPlace.y * vec2(0.6, -0.4);
          float small = 1.0 - smoothstep(4.0, 22.0, length(fwidth(vPlace.xz)));
          float grain = (lumps(spot / 11.0) - 0.5) * small + (lumps(spot / 37.0) - 0.5) * 0.8 + (lumps(spot / 140.0) - 0.5) * 0.7;
          float bare = 1.0 - smoothstep(0.35, 0.85, diffuseColor.g);
          diffuseColor.rgb = clamp(diffuseColor.rgb + grain * (0.05 + 0.42 * bare), 0.03, 1.0);
        `)
        .replace('#include <fog_fragment>', /* glsl */ `
        #ifdef USE_FOG
          float haze = max(vFogDepth - fogNear, 0.0) / (fogFar - fogNear);
          if (haze > 0.5) haze = 1.0 - 0.5 * exp(-(haze - 0.5) * 2.0);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, haze);
        #endif
      `);
    };
    super(geometry, material);
    this.name = 'mountains';
    this.frustumCulled = false;
    this.renderOrder = -900;
    this.onAfterRender = (renderer) => renderer.clearDepth();
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.removeFromParent();
  }
}
