import { MeshLambertMaterial, type Texture } from 'three';
import { LUMPS } from '../textures/glslNoise';

export interface RockySnowOptions {
  snow: Texture;
  /** Its alpha is its height. */
  rock: Texture;
  /** Metres that each picture covers. */
  snowSize?: number;
  rockSize?: number;
  /** Degrees. Snow stays on anything less steep. */
  bareFrom?: number;
  /** Fine grain for close up. Half grey changes nothing. */
  detail?: Texture;
}

/** Ground with snow where it can lie and bare rock where it is steep. Works at any angle and needs no texture coordinates. */
export function rockySnow({ snow, rock, snowSize = 6, rockSize = 5, bareFrom = 50, detail }: RockySnowOptions): MeshLambertMaterial {
  const material = new MeshLambertMaterial();
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uSnowMap: { value: snow }, uRockMap: { value: rock }, uSizes: { value: [1 / snowSize, 1 / rockSize] },
      uEdge: { value: Math.cos((bareFrom * Math.PI) / 180) }, uDetail: { value: detail ?? null },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPlace;\nvarying vec3 vFacing;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlace = (modelMatrix * vec4(position, 1.0)).xyz;\nvFacing = mat3(modelMatrix) * normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `
        #include <common>
        varying vec3 vPlace;
        varying vec3 vFacing;
        uniform sampler2D uSnowMap, uRockMap, uDetail;
        uniform vec2 uSizes;
        uniform float uEdge;
        ${LUMPS}
        // With the steps between dots given, as it is only looked up where there is rock
        vec4 rockAt(vec3 at, vec3 share, vec3 dx, vec3 dy) {
          vec4 sum = vec4(0.0);
          if (share.x > 0.0) sum += textureGrad(uRockMap, at.zy, dx.zy, dy.zy) * share.x;
          if (share.y > 0.0) sum += textureGrad(uRockMap, at.xz, dx.xz, dy.xz) * share.y;
          if (share.z > 0.0) sum += textureGrad(uRockMap, at.xy, dx.xy, dy.xy) * share.z;
          return sum;
        }
      `)
      .replace('#include <map_fragment>', /* glsl */ `
        vec3 facing = normalize(vFacing);
        vec3 share = pow(abs(facing), vec3(4.0));
        share /= share.x + share.y + share.z;
        share = max(share - 0.04, 0.0); // sides that hardly show aren't looked up
        share /= share.x + share.y + share.z;
        vec3 spot = vPlace * uSizes.y;
        // A second, larger copy hides that the picture repeats
        // The real slope of each triangle counts as well as the smoothed one, so that steep spots stay bare
        float level = abs(normalize(cross(dFdx(vPlace), dFdy(vPlace))).y);
        float lies = mix(facing.y, min(level, facing.y), 0.35) - uEdge + (lumps(vPlace.xz * 0.45) + lumps(vPlace.xz * 1.7) - 1.0) * 0.16;
        vec3 stepX = dFdx(spot), stepY = dFdy(spot);
        vec3 white = texture2D(uSnowMap, vPlace.xz * uSizes.x).rgb;
        vec4 stone = vec4(0.0), broad = vec4(0.0);
        float snowCover = 1.0;
        bool rocky = lies < 0.21; // the height of the rock can lower it by up to 0.13
        if (rocky) {
          stone = rockAt(spot, share, stepX, stepY);
          broad = rockAt(spot * 0.23 + 0.37, share, stepX * 0.23, stepY * 0.23);
          snowCover = smoothstep(-0.03, 0.07, lies + (stone.a - 0.55) * 0.07 + (broad.a - 0.55) * 0.16);
        }
        // Far off, only the large shapes show. Broad stains keep one face from looking like the next.
        float near = 1.0 - smoothstep(0.004, 0.03, length(abs(stepX) + abs(stepY)));
        vec3 bare = mix(vec3(0.115, 0.113, 0.112), stone.rgb, 0.25 + 0.75 * near) * (0.35 + dot(broad.rgb, vec3(2.6)));
        bare *= 0.72 + 0.6 * lumps(vec2(vPlace.x + vPlace.z, vPlace.y * 0.35) * 0.11);
        diffuseColor.rgb *= mix(bare, white, snowCover);
        ${detail ? /* glsl */ `
        vec3 fine = vPlace * 2.7;
        float close = 1.0 - smoothstep(0.004, 0.02, length(fwidth(fine)));
        float grit = texture2D(uDetail, fine.zy).g * share.x + texture2D(uDetail, fine.xz).g * share.y + texture2D(uDetail, fine.xy).g * share.z;
        diffuseColor.rgb *= 1.0 + (grit * 2.0 - 1.0) * close * mix(1.0, 0.45, snowCover);` : ''}
      `)
      .replace('#include <normal_fragment_maps>', /* glsl */ `
        #include <normal_fragment_maps>
        // Light and shade from the height of the rock
        vec3 sideways = dFdx(-vViewPosition), upwards = dFdy(-vViewPosition);
        float rise = 0.45 * (1.0 - snowCover);
        vec3 r1 = cross(upwards, normal), r2 = cross(normal, sideways);
        float area = dot(sideways, r1);
        if (rocky) {
          vec3 farX = stepX * 0.23, farY = stepY * 0.23;
          float fineX = 0.0, fineY = 0.0;
          if (near > 0.0) { // further off its fine relief is smaller than a dot
            fineX = (rockAt(spot + stepX, share, stepX, stepY).a - stone.a) * 0.7;
            fineY = (rockAt(spot + stepY, share, stepX, stepY).a - stone.a) * 0.7;
          }
          float acrossRise = fineX + (rockAt((spot + stepX) * 0.23 + 0.37, share, farX, farY).a - broad.a) * 2.0;
          float alongRise = fineY + (rockAt((spot + stepY) * 0.23 + 0.37, share, farX, farY).a - broad.a) * 2.0;
          normal = normalize(abs(area) * normal - sign(area) * (acrossRise * r1 + alongRise * r2) * rise);
        }
      `);
  };
  material.customProgramCacheKey = () => `rocky snow ${!!detail}`;
  return material;
}
