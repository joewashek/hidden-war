import {
  FramebufferTexture, LinearFilter, ShaderMaterial, Vector2, WebGLRenderTarget, type Camera, type Scene, type Texture, type WebGLRenderer,
} from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/** How the finished picture is treated. All 0 (and `colour` 1) leaves it as it was drawn. */
export interface Grade {
  /** 1 is unchanged, 0 is black and white. */
  colour: number;
  /** Shifts dark parts towards blue-grey, 0 to 1. Lamps and faces keep their warmth. */
  cold: number;
  /** Deeper middle tones, 0 to 1. The darkest parts stay as light as they were, as hiding depends on seeing them. */
  contrast: number;
  /** Light spilling from the brightest parts, 0 to 1. */
  bloom: number;
  /** Film grain, 0 to 1. */
  grain: number;
}

export const NO_GRADE: Grade = { colour: 1, cold: 0, contrast: 0, bloom: 0, grain: 0 };

const VERTEX = /* glsl */ `varying vec2 vAt; void main() { vAt = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }`;
const BRIGHT = /* glsl */ `
  varying vec2 vAt; uniform sampler2D uFrom; uniform vec2 uStep;
  void main() {
    vec3 sum = vec3(0.0);
    for (int i = 0; i < 4; i++) sum += texture2D(uFrom, vAt + (vec2(i % 2, i / 2) * 2.0 - 1.0) * uStep).rgb;
    sum *= 0.25;
    float bright = max(sum.r, max(sum.g, sum.b));
    gl_FragColor = vec4(sum * smoothstep(0.72, 1.0, bright), 1.0);
  }`;
const BLUR = /* glsl */ `
  varying vec2 vAt; uniform sampler2D uFrom; uniform vec2 uStep;
  void main() {
    vec3 sum = texture2D(uFrom, vAt).rgb * 0.227;
    sum += (texture2D(uFrom, vAt + uStep * 1.385).rgb + texture2D(uFrom, vAt - uStep * 1.385).rgb) * 0.316;
    sum += (texture2D(uFrom, vAt + uStep * 3.231).rgb + texture2D(uFrom, vAt - uStep * 3.231).rgb) * 0.0703;
    gl_FragColor = vec4(sum, 1.0);
  }`;
const GRADE = /* glsl */ `
  varying vec2 vAt; uniform sampler2D uFrom, uGlow; uniform float uColour, uCold, uContrast, uBloom, uGrain, uSeed, uSplit;
  float dice(vec2 cell) {
    uvec2 q = uvec2(ivec2(cell)) * uvec2(1597334673u, 3812015801u);
    uint n = (q.x ^ q.y ^ uint(uSeed)) * 1597334673u;
    n = (n ^ (n >> 15u)) * 2246822519u;
    return float((n ^ (n >> 13u)) >> 8u) / 16777216.0;
  }
  void main() {
    vec3 c = texture2D(uFrom, vAt).rgb;
    if (vAt.x >= uSplit) {
      c = 1.0 - (1.0 - c) * (1.0 - texture2D(uGlow, vAt).rgb * uBloom);
      float light = dot(c, vec3(0.30, 0.59, 0.11));
      c = mix(vec3(light), c, uColour);
      float shade = 1.0 - smoothstep(0.05, 0.65, light);
      c *= mix(vec3(1.0), vec3(0.84, 1.0, 1.14), uCold * shade);
      // A gentle S, which leaves black, white and the near-black alone
      vec3 curved = c + (c - 0.42) * c * (1.0 - c) * 1.6;
      c = mix(c, curved, uContrast * smoothstep(0.03, 0.22, light));
      vec2 dot_ = floor(gl_FragCoord.xy);
      float noise = dice(dot_) + dice(dot_ + 4096.0) - 1.0;
      c += noise * (uGrain * 0.16 * (0.25 + sqrt(max(light, 0.0)) * (1.0 - light)) + 1.0 / 255.0); // the last bit hides bands in dark skies
    }
    if (uSplit > 0.0 && abs(gl_FragCoord.x - uSplit * float(textureSize(uFrom, 0).x)) < 1.0) c = vec3(0.8);
    gl_FragColor = vec4(c, 1.0);
  }`;

const GRAINS_PER_SECOND = 24;

/**
 * Draws a scene and then treats the finished picture: colour, a little glow, film grain. It works on a copy of what is on
 * the screen, so that smoke, glows and smooth edges look the same as without it.
 */
export class FinalPicture {
  readonly grade: Grade;
  enabled = true;
  /** 0 to 1: how much of the picture, from the left, is shown untreated for comparison. */
  split = 0;
  private copy: FramebufferTexture | undefined;
  private readonly small = [0, 1].map(() => new WebGLRenderTarget(1, 1, { depthBuffer: false }));
  private readonly bright = pass(BRIGHT);
  private readonly blur = pass(BLUR);
  private readonly last = pass(GRADE, {
    uGlow: { value: null }, uColour: { value: 1 }, uCold: { value: 0 }, uContrast: { value: 0 }, uBloom: { value: 0 }, uGrain: { value: 0 }, uSeed: { value: 0 }, uSplit: { value: 0 },
  });
  private readonly quad = new FullScreenQuad(this.last);
  private readonly size = new Vector2();

  constructor(private readonly renderer: WebGLRenderer, grade: Partial<Grade> = {}) {
    this.grade = { ...NO_GRADE, ...grade };
  }

  render(scene: Scene, camera: Camera): void {
    const { renderer, grade } = this;
    renderer.render(scene, camera);
    if (!this.enabled) return;
    const { x: width, y: height } = renderer.getDrawingBufferSize(this.size);
    if (width === 0 || height === 0) return;
    if (this.copy?.image.width !== width || this.copy.image.height !== height) this.resize(width, height);
    const copy = this.copy!;
    renderer.copyFramebufferToTexture(copy);

    const [a, b] = this.small as [WebGLRenderTarget, WebGLRenderTarget];
    if (grade.bloom > 0) {
      this.draw(this.bright, copy, 1 / width, 1 / height, a);
      for (const reach of [1, 2.2]) {
        this.draw(this.blur, a.texture, reach / a.width, 0, b);
        this.draw(this.blur, b.texture, 0, reach / a.height, a);
      }
    }
    const { uniforms } = this.last;
    uniforms.uGlow!.value = a.texture;
    uniforms.uColour!.value = grade.colour;
    uniforms.uCold!.value = grade.cold;
    uniforms.uContrast!.value = grade.contrast;
    uniforms.uBloom!.value = grade.bloom;
    uniforms.uGrain!.value = grade.grain;
    uniforms.uSeed!.value = Math.floor((performance.now() / 1000) * GRAINS_PER_SECOND) % 100000;
    uniforms.uSplit!.value = this.split;
    this.draw(this.last, copy, 0, 0, null);
  }

  dispose(): void {
    this.copy?.dispose();
    for (const thing of [...this.small, this.bright, this.blur, this.last, this.quad]) thing.dispose();
  }

  private resize(width: number, height: number): void {
    this.copy?.dispose();
    this.copy = new FramebufferTexture(width, height);
    this.copy.minFilter = this.copy.magFilter = LinearFilter;
    for (const target of this.small) target.setSize(Math.ceil(width / 4), Math.ceil(height / 4));
  }

  private draw(material: ShaderMaterial, from: Texture, x: number, y: number, to: WebGLRenderTarget | null): void {
    material.uniforms.uFrom!.value = from;
    (material.uniforms.uStep!.value as Vector2).set(x, y);
    this.quad.material = material;
    this.renderer.setRenderTarget(to);
    this.quad.render(this.renderer);
    this.renderer.setRenderTarget(null);
  }
}

function pass(fragmentShader: string, uniforms: ShaderMaterial['uniforms'] = {}): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: VERTEX, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: { uFrom: { value: null }, uStep: { value: new Vector2() }, ...uniforms },
  });
}
