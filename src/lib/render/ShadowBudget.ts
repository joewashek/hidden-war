import type { PointLight, SpotLight, Vector3 } from 'three';

const FADE = 0.35; // seconds
const CLEARLY = 1.4; // a light must matter this much more than another to take its shadows, or they would keep swapping

/**
 * Lets only the lights that matter most to the viewer cast shadows. Give it lights of one kind. Always the same number
 * of them does, because three.js rebuilds every material when that number changes. Shadows fade out and in when they
 * move from one light to another, which people notice: allow enough of them that it happens far away or out of sight.
 */
export class ShadowBudget<Light extends SpotLight | PointLight> {
  private readonly casting: { light: Light; next?: Light }[];

  constructor(private readonly lights: readonly Light[], most: number) {
    if (new Set(lights.map((light) => light.type)).size > 1) throw new Error('Give each kind of light its own budget');
    lights.forEach((light, i) => (light.castShadow = i < most));
    this.casting = lights.slice(0, most).map((light) => ({ light }));
  }

  /** Moves them at once, such as after a jump to another place. */
  settle(viewer: Vector3): void {
    this.update(viewer, Infinity);
    this.update(viewer, Infinity);
  }

  update(viewer: Vector3, delta: number): void {
    const step = delta / FADE;
    const weights = new Map(this.lights.map((light) => [light, light.intensity / Math.max(light.position.distanceToSquared(viewer), 4)]));
    const weigh = (light: Light) => weights.get(light)!;
    const taken = new Set(this.casting.flatMap(({ light, next }) => (next ? [light, next] : [light])));
    const free = this.lights.filter((light) => !taken.has(light)).sort((a, b) => weigh(b) - weigh(a));
    const idle = this.casting.filter(({ next }) => !next).sort((a, b) => weigh(a.light) - weigh(b.light));
    for (const place of idle) {
      const best = free[0];
      if (!best || weigh(best) <= weigh(place.light) * CLEARLY) break;
      place.next = best;
      free.shift();
    }
    for (const place of this.casting) {
      const { shadow } = place.light;
      if (!place.next) {
        shadow.intensity = Math.min(shadow.intensity + step, 1);
        continue;
      }
      shadow.intensity = Math.max(shadow.intensity - step, 0);
      if (shadow.intensity > 0) continue;
      place.light.castShadow = false;
      shadow.dispose();
      shadow.map = null;
      place.light = place.next;
      place.next = undefined;
      place.light.castShadow = true;
      place.light.shadow.intensity = 0;
    }
  }
}
