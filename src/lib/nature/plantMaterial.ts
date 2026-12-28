import { DoubleSide, MeshLambertMaterial, ShaderChunk, type Texture } from 'three';
import { LUMPS } from '../textures/glslNoise';

export interface PlantLook {
  /** How much snow lies on it, 0 to 1. Shared, so one value changes everything made with it. */
  snow: { value: number };
  /** Twigs cut out of a picture whose upper half shows them under snow. See tools/models/plant_shape.py. */
  cutOut?: boolean;
  /** A flat picture that always turns towards the camera. */
  facing?: boolean;
  /** For taking such a picture: leaves out dots instead of making them half clear. */
  photo?: boolean;
  /** Comes into view or goes out of view between two distances, in metres, by thinning out its pixels. */
  fade?: { from: number; to: number; comes: boolean };
}

// Lamps, flashes and fires light plants by their corners and without shadows. Twigs lie many layers deep, so working out
// every lamp for every dot is by far the slowest part of a wood. The sun or moon and its shadows stay exact.
const LAMPS_AT_CORNERS = /* glsl */ `
  vLamps = vec3(0.0);
  #if NUM_POINT_LIGHTS > 0 || NUM_SPOT_LIGHTS > 0
  IncidentLight lamp;
  vec3 facingLamp = normalize(vNormal);
  #endif
  #if NUM_POINT_LIGHTS > 0
  for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
    getPointLightInfo(pointLights[i], mvPosition.xyz, lamp);
    vLamps += lamp.color * saturate(dot(facingLamp, lamp.direction));
  }
  #endif
  #if NUM_SPOT_LIGHTS > 0
  for (int i = 0; i < NUM_SPOT_LIGHTS; i++) {
    getSpotLightInfo(spotLights[i], mvPosition.xyz, lamp);
    vLamps += lamp.color * saturate(dot(facingLamp, lamp.direction));
  }
  #endif
`;
// Its part for the sky's light, unused here, needs functions that only exist for dots.
const LIGHTS_FOR_CORNERS = '#define dFdx(x) 0.0\n#define dFdy(x) 0.0\n#include <lights_pars_begin>\n#undef dFdx\n#undef dFdy';
const OTHER_LIGHTS = ShaderChunk.lights_fragment_begin.replace('( NUM_POINT_LIGHTS > 0 )', '( 0 > 0 )').replace('( NUM_SPOT_LIGHTS > 0 )', '( 0 > 0 )');

/** The surface of anything that grows or lies outdoors: takes snow, and changes over with distance. */
export function plantMaterial(map: Texture | null, look: PlantLook): MeshLambertMaterial {
  const { cutOut = false, facing = false, photo = false, fade } = look;
  const material = new MeshLambertMaterial({ map });
  if (cutOut || facing) {
    material.side = DoubleSide;
    material.alphaTest = facing ? 0.35 : 0.4;
    material.alphaToCoverage = !photo;
  }
  const range = { value: [fade?.from ?? 0, fade?.to ?? 0] };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSnow = look.snow;
    shader.uniforms.uFade = range;
    const place = /* glsl */ `
      vec4 plantAt = modelMatrix * ${'' /* where its foot is */}
      #ifdef USE_INSTANCING
        instanceMatrix *
      #endif
      vec4(0.0, 0.0, 0.0, 1.0);
      vAway = distance(plantAt.xyz, cameraPosition);
    `;
    let vertex = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + LIGHTS_FOR_CORNERS + '\nvarying float vAway;\nvarying vec3 vSpot;\nvarying vec3 vLamps;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>\n${place}`)
      .replace('#include <project_vertex>', /* glsl */ `
        #include <project_vertex>
        vSpot = (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz; // from the eye, in world directions
        ${LAMPS_AT_CORNERS}
      `);
    if (facing) {
      vertex = vertex
        .replace('#include <beginnormal_vertex>', /* glsl */ `
          vec2 toEye = normalize(cameraPosition.xz - plantAt.xz);
          vec3 aside = vec3(toEye.y, 0.0, -toEye.x);
          // Lit as if it were round
          vec3 objectNormal = normalize(aside * (uv.x - 0.5) * 1.5 + vec3(toEye.x, 0.0, toEye.y) * 0.6 + vec3(0.0, 0.3 + uv.y * 0.5, 0.0));
          if (fract(plantAt.x * 0.37 + plantAt.z * 0.61) > 0.5) vMapUv.x = 1.0 - vMapUv.x;
        `)
        .replace('#include <begin_vertex>', 'vec3 transformed = aside * position.x + vec3(0.0, position.y, 0.0);');
    }
    shader.vertexShader = vertex;

    const snowed = facing ? /* glsl */ `
      vec4 taken = texture2D(map, vMapUv);
      diffuseColor *= vec4(taken.rgb / max(taken.a, 0.04), taken.a); // it was taken on black
    ` : cutOut ? /* glsl */ `
      vec4 green = texture2D(map, vMapUv), white = texture2D(map, vMapUv - vec2(0.0, 0.5));
      if (max(green.a, white.a) < 0.04) discard; // nothing there: saves the work below, as twigs lie many layers deep
      // Seen from below, a branch shows less of the snow lying on it.
      float laden = uSnow * mix(0.35, 1.0, smoothstep(-0.55, 0.15, -normalize(vSpot).y));
      // Less snow means fewer clumps of it, not thinner snow everywhere.
      float clear = 1.0 - smoothstep(0.15, 0.6, length(fwidth(vMapUv)) * 41.0); // too small to see from afar
      if (clear > 0.0) {
        float clump = 0.6 * lumps(vMapUv * 17.0) + 0.4 * lumps(vMapUv * 41.0 + 7.0);
        laden = mix(laden, smoothstep(clump - 0.10, clump + 0.10, laden * 0.9 + 0.05), clear);
      }
      diffuseColor *= mix(green, white, laden);
    ` : /* glsl */ `
      #include <map_fragment>
      float upwards = dot(normalize(vNormal), (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
      float ragged = (dot(diffuseColor.rgb, vec3(0.333)) - 0.15) * 0.9;
      float edge = mix(1.15, 0.42, uSnow);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.84, 0.90), smoothstep(edge - 0.10, edge + 0.10, upwards + ragged) * step(0.001, uSnow));
    `;
    let fragment = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vAway;\nvarying vec3 vSpot;\nvarying vec3 vLamps;\nuniform float uSnow;\nuniform vec2 uFade;\n' + LUMPS)
      .replace('#include <lights_fragment_begin>', `${OTHER_LIGHTS}\nreflectedLight.directDiffuse += vLamps * BRDF_Lambert(material.diffuseColor);`);
    if (snowed) fragment = fragment.replace('#include <map_fragment>', snowed);
    if (cutOut || facing) {
      // The same light on both sides of a leaf
      fragment = fragment.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0;\nvec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;');
    }
    if (cutOut || facing) {
      // Close by, twigs have a sharp edge. Further off they are thinner than a dot of the screen, and cover it in part.
      fragment = fragment.replace('#include <alphatest_fragment>', /* glsl */ `
        vec2 dots = vMapUv * vec2(textureSize(map, 0));
        vec2 across = dFdx(dots), along = dFdy(dots);
        float shrunk = clamp(0.5 * log2(max(dot(across, across), dot(along, along))) + 0.3, 0.0, 1.0);
        float sharp = smoothstep(alphaTest, alphaTest + fwidth(diffuseColor.a) + 0.001, diffuseColor.a);
        diffuseColor.a = mix(sharp, min(diffuseColor.a * 1.25, 1.0), shrunk);
        ${photo ? 'if (diffuseColor.a < fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) + 0.02) discard;\ndiffuseColor.a = 1.0;' : 'if (diffuseColor.a < 0.1) discard;'}
      `);
    }
    if (fade) {
      fragment = fragment.replace('#include <clipping_planes_fragment>', /* glsl */ `
        #include <clipping_planes_fragment>
        float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        if (${fade.comes ? 'grain >= ' : 'grain < '} smoothstep(uFade.x, uFade.y, vAway)) discard;
      `);
    }
    shader.fragmentShader = fragment;
  };
  material.customProgramCacheKey = () => `plant ${cutOut} ${facing} ${photo} ${fade ? fade.comes : 'always'}`;
  return material;
}
