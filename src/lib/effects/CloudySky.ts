import { BackSide, Color, Mesh, ShaderMaterial, SphereGeometry, Vector2, type Vector3 } from 'three';
import { LUMPS } from '../textures/glslNoise';

export interface CloudySkyColors {
  /** At the skyline. Use the fog's colour, so that far-off ground melts into the sky. */
  horizon: Color;
  /** The thick and the thin parts of the clouds. */
  dark: Color;
  light: Color;
}

/** A closed, drifting cover of clouds behind everything else. Always around the camera, so it needs no position. */
export class CloudySky extends Mesh<SphereGeometry, ShaderMaterial> {
  constructor() {
    super(new SphereGeometry(1, 32, 24), new ShaderMaterial({
      side: BackSide, depthWrite: false, fog: false,
      uniforms: { uHorizon: { value: new Color() }, uDark: { value: new Color() }, uLight: { value: new Color() }, uDrift: { value: new Vector2() } },
      vertexShader: /* glsl */ `
        varying vec3 vWay;
        void main() {
          vWay = position;
          gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
          gl_Position.z = gl_Position.w * 0.9999999; // behind everything, and drawn last, so only where it shows
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vWay;
        uniform vec3 uHorizon, uDark, uLight;
        uniform vec2 uDrift;
        ${LUMPS}
        float layers(vec2 at) {
          float sum = 0.0, part = 0.5;
          for (int i = 0; i < 5; i++) {
            sum += lumps(at) * part;
            at = mat2(1.6, 1.2, -1.2, 1.6) * at + 7.3;
            part *= 0.5;
          }
          return sum;
        }
        void main() {
          vec3 way = normalize(vWay);
          // As if on a flat ceiling, drawn together towards the skyline
          vec2 at = way.xz / (max(way.y, 0.0) + 0.22) * 1.1 + uDrift;
          float bend = layers(at * 0.7);
          float cloud = smoothstep(0.28, 0.72, layers(at + bend * 1.3 - uDrift * 0.3));
          vec3 color = mix(uHorizon, mix(uDark, uLight, cloud), smoothstep(0.02, 0.38, way.y));
          // A little noise hides the steps between dark shades
          color += (dice(gl_FragCoord.xy) - 0.5) / 400.0;
          gl_FragColor = vec4(max(color, 0.0), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    }));
    this.frustumCulled = false;
    this.renderOrder = 1000;
    this.name = 'sky';
  }

  setColors({ horizon, dark, light }: CloudySkyColors): void {
    const { uHorizon, uDark, uLight } = this.material.uniforms;
    (uHorizon!.value as Color).copy(horizon);
    (uDark!.value as Color).copy(dark);
    (uLight!.value as Color).copy(light);
  }

  update(delta: number, wind: Vector3): void {
    (this.material.uniforms.uDrift!.value as Vector2).addScaledVector(new Vector2(-wind.x, -wind.z), delta * 0.0022);
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.removeFromParent();
  }
}
