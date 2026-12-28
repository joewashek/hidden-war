import { MeshLambertMaterial, MeshPhongMaterial, type ColorRepresentation, type Texture } from 'three';
import { LUMPS } from '../textures/glslNoise';

export interface SurfaceOptions {
  map: Texture;
  tint?: ColorRepresentation;
  /** Metres the picture covers, for shapes whose texture coordinates are in metres. Default: leave them as they are. */
  size?: number;
  /** Fine grain that shows up close. Half grey changes nothing. */
  detail?: Texture;
  /** How often the grain repeats across one picture, and how strong it is. */
  detailRepeat?: number;
  detailStrength?: number;
  /** 0 to 1: large light and dark patches, which hide that the picture repeats. */
  patches?: number;
  /** How much snow lies on whatever faces up, 0 to 1. Shared, so one value changes everything made with it. */
  snow?: { value: number };
  /** 0 to 1. For glass, ice and wet things. */
  shine?: number;
}

/** A photo as a plain material of the time, with grain close up and snow on top. */
export function surface(options: SurfaceOptions): MeshLambertMaterial | MeshPhongMaterial {
  const { map: picture, tint = 0xffffff, size, detail, detailRepeat = 7, detailStrength = 1, patches = 0.25, snow, shine = 0 } = options;
  let map = picture;
  if (size !== undefined) {
    map = picture.clone(); // shares the image
    map.repeat.set(1 / size, 1 / size);
  }
  const material = shine > 0
    ? new MeshPhongMaterial({ map, color: tint, specular: 0x3a424c, shininess: 12 + shine * 80 })
    : new MeshLambertMaterial({ map, color: tint });
  if (material instanceof MeshPhongMaterial) material.specular.multiplyScalar(shine);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uDetail: { value: detail ?? null }, uGrain: { value: [detailRepeat, detailStrength] }, uPatches: { value: patches }, uSnow: snow ?? { value: 0 },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPlace;')
      .replace('#include <project_vertex>', /* glsl */ `
        #include <project_vertex>
        vec4 placed = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          placed = instanceMatrix * placed;
        #endif
        vPlace = (modelMatrix * placed).xyz;
      `);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vPlace;\nuniform sampler2D uDetail;\nuniform vec2 uGrain;\nuniform float uPatches, uSnow;\n${LUMPS}`)
      .replace('#include <map_fragment>', /* glsl */ `
        #include <map_fragment>
        float bright = dot(diffuseColor.rgb, vec3(0.333));
        float upwards = dot(normalize(vNormal), (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
        vec2 broad = abs(upwards) > 0.7 ? vPlace.xz : vec2(vPlace.x + vPlace.z, vPlace.y);
        diffuseColor.rgb *= 1.0 + uPatches * (lumps(broad * 0.55) + lumps(broad * 1.7 + 9.0) - 1.0);
        ${snow ? /* glsl */ `
        // Ragged where it thins out, and it lies in the dark hollows first
        float ragged = (lumps(vPlace.xz * 7.0) + lumps(vPlace.xz * 23.0) - 1.0) * 0.22 - (bright - 0.12) * 0.5;
        float edge = mix(1.3, 0.5, uSnow);
        float lies = smoothstep(edge - 0.09, edge + 0.09, upwards + ragged) * step(0.001, uSnow);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.70, 0.74, 0.80), lies);` : ''}
        ${detail ? /* glsl */ `
        vec2 fine = vMapUv * uGrain.x;
        float close = 1.0 - smoothstep(0.004, 0.02, max(length(dFdx(fine)), length(dFdy(fine))));
        diffuseColor.rgb *= 1.0 + (texture2D(uDetail, fine).g * 2.0 - 1.0) * uGrain.y * close;` : ''}
      `);
  };
  material.customProgramCacheKey = () => `surface ${!!detail} ${!!snow}`;
  return material;
}
