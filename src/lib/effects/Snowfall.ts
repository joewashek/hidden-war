import {
  BufferAttribute, BufferGeometry, Color, Points, ShaderMaterial, Vector2, Vector3, type WebGLRenderer,
} from 'three';

export interface SnowfallOptions {
  count?: number;
  /** Size in metres of the box of snow that follows the viewer. */
  box?: Vector3;
  /** Metres per second, including the fall. */
  velocity?: Vector3;
  /** Flake diameter in metres. */
  size?: number;
  /** Colour of flakes away from the light. */
  color?: Color;
  /** One lamp that lights nearby flakes. `range` is where it fades to a fifth. */
  light?: { position: Vector3; color: Color; range: number };
}

const vertexShader = /* glsl */ `
  uniform vec3 uOffset, uCenter, uBox, uColor, uLightPosition, uLightColor;
  uniform float uSize, uHalfHeight, uLightRange, uTime;
  attribute float seed;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec3 p = position + uOffset;
    p.xz += 0.15 * vec2(sin(uTime * 1.3 + seed * 40.0), cos(uTime * 1.1 + seed * 70.0));
    p = mod(p - uCenter, uBox) - 0.5 * uBox + uCenter;
    vec4 view = viewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * view;
    float pixels = uSize * (0.6 + 0.8 * seed) * projectionMatrix[1][1] * uHalfHeight / max(-view.z, 0.01);
    gl_PointSize = clamp(pixels, 1.5, 24.0);
    float d = distance(p, uLightPosition) / uLightRange;
    vColor = uColor + uLightColor / (1.0 + 4.0 * d * d);
    // Fade out right in front of the eye and towards the edge of the box.
    vec3 edge = abs(p - uCenter) / (0.5 * uBox);
    vAlpha = smoothstep(0.3, 1.2, -view.z) * (1.0 - smoothstep(0.7, 1.0, max(edge.x, max(edge.y, edge.z))));
    vAlpha *= min(pixels / 1.5, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    gl_FragColor = vec4(vColor, vAlpha * smoothstep(0.5, 0.15, d));
    #include <colorspace_fragment>
  }
`;

/** Snow that surrounds the viewer. Call `update()` every frame. */
export class Snowfall extends Points<BufferGeometry, ShaderMaterial> {
  readonly velocity: Vector3;
  private static readonly drawSize = new Vector2();

  constructor(options: SnowfallOptions = {}) {
    const {
      count = 6000, box = new Vector3(30, 14, 30), velocity = new Vector3(1.5, -1.6, 0.5), size = 0.025,
      color = new Color(0.03, 0.04, 0.06), light,
    } = options;
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      new Vector3().random().multiply(box).toArray(positions, i * 3);
      seeds[i] = Math.random();
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setAttribute('seed', new BufferAttribute(seeds, 1));
    super(geometry, new ShaderMaterial({
      vertexShader, fragmentShader, transparent: true, depthWrite: false,
      uniforms: {
        uOffset: { value: new Vector3() }, uCenter: { value: new Vector3() }, uBox: { value: box.clone() },
        uColor: { value: color }, uSize: { value: size }, uHalfHeight: { value: 1 }, uTime: { value: 0 },
        uLightPosition: { value: light?.position ?? new Vector3() },
        uLightColor: { value: light?.color ?? new Color(0, 0, 0) },
        uLightRange: { value: light?.range ?? 1 },
      },
    }));
    this.velocity = velocity.clone();
    this.frustumCulled = false;
    this.onBeforeRender = (renderer) => {
      const height = (renderer as WebGLRenderer).getDrawingBufferSize(Snowfall.drawSize).y;
      this.material.uniforms.uHalfHeight!.value = height / 2;
    };
  }

  /** Colour of flakes away from the lamp. */
  get color(): Color {
    return this.material.uniforms.uColor!.value as Color;
  }

  /** How many of the flakes fall, 0 to 1. */
  set amount(share: number) {
    this.geometry.setDrawRange(0, Math.round(this.geometry.getAttribute('position').count * share));
  }

  /** Changing `light.color` scales or switches off the lamp's effect. */
  get lightColor(): Color {
    return this.material.uniforms.uLightColor!.value as Color;
  }

  update(delta: number, viewer: Vector3): void {
    const { uOffset, uCenter, uBox, uTime } = this.material.uniforms;
    const offset = uOffset!.value as Vector3;
    const box = uBox!.value as Vector3;
    offset.addScaledVector(this.velocity, delta);
    // Whole boxes make no difference to the picture; dropping them keeps precision.
    offset.set(offset.x % box.x, offset.y % box.y, offset.z % box.z);
    (uCenter!.value as Vector3).copy(viewer);
    uTime!.value += delta;
  }
}
