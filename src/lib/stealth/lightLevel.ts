import { HemisphereLight, MathUtils, SpotLight, Vector3, type Color, type PointLight } from 'three';
import type { SightBlocker } from './lineOfSight';

const FULLY_LIT = 4; // brightness at which more light no longer matters

const luminance = ({ r, g, b }: Color) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const source = new Vector3();
const aim = new Vector3();
const ray = new Vector3();

/**
 * How well lit a point is, 0 to 1, from the same lights the player sees. Uses
 * three's own falloff, and shadows only for lights that cast them, so what looks
 * dark is dark.
 */
export function lightLevel(
  point: Vector3, lights: readonly (SpotLight | PointLight | HemisphereLight)[], blocked: SightBlocker,
): number {
  let total = 0;
  for (const light of lights) {
    if (light.intensity <= 0 || !light.visible) continue;
    if (light instanceof HemisphereLight) {
      total += (light.intensity * (luminance(light.color) + luminance(light.groundColor))) / 2;
      continue;
    }
    light.getWorldPosition(source);
    ray.subVectors(point, source);
    const distance = Math.max(ray.length(), 0.1);
    if (light.distance > 0 && distance >= light.distance) continue;
    let strength = light.intensity * luminance(light.color) * distance ** -light.decay;
    if (light.distance > 0) strength *= (1 - (distance / light.distance) ** 4) ** 2;
    if (light instanceof SpotLight) {
      light.target.getWorldPosition(aim).sub(source).normalize();
      const angle = ray.dot(aim) / distance;
      strength *= MathUtils.smoothstep(angle, Math.cos(light.angle), Math.cos(light.angle * (1 - light.penumbra)));
    }
    if (strength > 0.001 && !(light.castShadow && blocked(source, point))) total += strength;
  }
  // Eyes respond to ratios, so dim light counts for more than its raw share.
  return Math.min(Math.sqrt(total / FULLY_LIT), 1);
}
