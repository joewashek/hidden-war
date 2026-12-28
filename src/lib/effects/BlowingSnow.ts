import {
  Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial, Vector3,
} from 'three';
import { LUMPS } from '../textures/glslNoise';

export interface BlowingSnowOptions {
  ground: { heightAt(x: number, z: number): number };
  count?: number;
  /** Metres around the viewer. */
  reach?: number;
}

const STEEP = 1.1; // metres up per metre along: no loose snow lies there

/** Wisps of loose snow that the wind chases along the ground. Call `update()` every frame. */
export class BlowingSnow extends Mesh<InstancedBufferGeometry, ShaderMaterial> {
  private readonly ground: BlowingSnowOptions['ground'];
  private readonly reach: number;
  private readonly wisps: { x: number; z: number; age: number; life: number; pace: number; bare: boolean }[];
  private readonly places: InstancedBufferAttribute;
  private readonly fades: InstancedBufferAttribute;

  constructor({ ground, count = 160, reach = 38 }: BlowingSnowOptions) {
    const geometry = new InstancedBufferGeometry();
    const plane = new PlaneGeometry(1, 1);
    geometry.index = plane.index;
    geometry.setAttribute('position', plane.getAttribute('position'));
    geometry.instanceCount = count;
    const places = new InstancedBufferAttribute(new Float32Array(count * 3), 3).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
    const fades = new InstancedBufferAttribute(new Float32Array(count), 1).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
    geometry.setAttribute('place', places);
    geometry.setAttribute('fade', fades);
    geometry.setAttribute('seed', new InstancedBufferAttribute(Float32Array.from({ length: count }, () => Math.random()), 1));
    super(geometry, new ShaderMaterial({
      transparent: true, depthWrite: false, side: 2,
      uniforms: { uColor: { value: new Color(1, 1, 1) }, uWind: { value: new Vector3(1, 0, 0) }, uTime: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute vec3 place;
        attribute float fade, seed;
        uniform vec3 uWind;
        varying vec2 vAt;
        varying float vFade, vSeed;
        void main() {
          // Lies along the wind and turns its flat side to the eye
          vec3 toEye = normalize(cameraPosition - place);
          vec3 up = cross(toEye, uWind);
          float side = length(up);
          up = up / max(side, 0.001) * (up.y < 0.0 ? -1.0 : 1.0);
          float tall = 0.45 + seed * 0.7, wide = 3.5 + fract(seed * 7.0) * 5.0;
          vec4 view = viewMatrix * vec4(place + uWind * position.x * wide + up * position.y * tall + vec3(0.0, tall * 0.3, 0.0), 1.0);
          vAt = position.xy + 0.5;
          vSeed = seed;
          vFade = fade * smoothstep(0.1, 0.5, side) * smoothstep(1.0, 4.0, -view.z);
          gl_Position = projectionMatrix * view;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vAt;
        varying float vFade, vSeed;
        uniform vec3 uColor;
        uniform float uTime;
        ${LUMPS}
        void main() {
          vec2 at = vec2(vAt.x * 3.0 - uTime * 1.2 + vSeed * 50.0, vAt.y * 3.0 + vSeed * 90.0);
          float thick = lumps(at) * 0.6 + lumps(at * vec2(2.3, 2.7) + 4.0) * 0.4;
          float edge = smoothstep(0.0, 0.3, vAt.x) * smoothstep(1.0, 0.6, vAt.x) * smoothstep(0.0, 0.3, vAt.y) * smoothstep(1.0, 0.35, vAt.y);
          gl_FragColor = vec4(uColor, smoothstep(0.35, 0.85, thick) * edge * vFade);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    }));
    this.ground = ground;
    this.reach = reach;
    this.places = places;
    this.fades = fades;
    this.frustumCulled = false;
    this.wisps = Array.from({ length: count }, () => ({ x: Infinity, z: 0, age: 0, life: 0, pace: 1, bare: false }));
  }

  get color(): Color {
    return this.material.uniforms.uColor!.value as Color;
  }

  /** `amount` is how thick it is, 0 to 1. */
  update(delta: number, viewer: Vector3, wind: Vector3, amount: number): void {
    const { ground, reach } = this;
    this.visible = amount > 0.01;
    if (!this.visible) return;
    const speed = Math.hypot(wind.x, wind.z);
    if (speed > 0.01) (this.material.uniforms.uWind!.value as Vector3).set(wind.x / speed, 0, wind.z / speed);
    this.material.uniforms.uTime!.value = (this.material.uniforms.uTime!.value + delta) % 1000;
    this.wisps.forEach((wisp, i) => {
      wisp.age += delta;
      wisp.x += wind.x * wisp.pace * delta;
      wisp.z += wind.z * wisp.pace * delta;
      const away = Math.hypot(wisp.x - viewer.x, wisp.z - viewer.z);
      if (wisp.age > wisp.life || !(away < reach)) {
        const angle = Math.random() * Math.PI * 2;
        const distance = Math.sqrt(Math.random()) * reach * 0.95;
        wisp.x = viewer.x + Math.cos(angle) * distance;
        wisp.z = viewer.z + Math.sin(angle) * distance;
        wisp.life = 1.2 + Math.random() * 2;
        wisp.age = 0;
        wisp.pace = 0.7 + Math.random() * 0.4;
        wisp.bare = Math.max(
          Math.abs(ground.heightAt(wisp.x + 1, wisp.z) - ground.heightAt(wisp.x - 1, wisp.z)),
          Math.abs(ground.heightAt(wisp.x, wisp.z + 1) - ground.heightAt(wisp.x, wisp.z - 1)),
        ) / 2 > STEEP;
      }
      this.places.setXYZ(i, wisp.x, ground.heightAt(wisp.x, wisp.z), wisp.z);
      const edge = Math.min((reach - Math.hypot(wisp.x - viewer.x, wisp.z - viewer.z)) / (reach * 0.3), 1);
      this.fades.setX(i, wisp.bare ? 0 : Math.sin((Math.PI * wisp.age) / wisp.life) * Math.max(edge, 0) * amount);
    });
    this.places.needsUpdate = this.fades.needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.removeFromParent();
  }
}
