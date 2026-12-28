import { DirectionalLight, SpotLight, PointLight, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { ShadowBudget } from './ShadowBudget';
import { steadySun } from './steadySun';

const row = () => Array.from({ length: 6 }, (_, i) => {
  const light = new SpotLight(0xffffff, 10);
  light.position.set(i * 10, 3, 0);
  return light;
});
const casting = (lights: SpotLight[]) => lights.flatMap((light, i) => (light.castShadow ? [i] : []));

describe('ShadowBudget', () => {
  it('gives the shadows to the nearest lights, and always the same number of them', () => {
    const lights = row();
    const budget = new ShadowBudget(lights, 2);
    for (let x = 0; x <= 50; x += 0.5) {
      budget.update(new Vector3(x, 1.7, 0), 0.05);
      expect(casting(lights)).toHaveLength(2);
    }
    for (let i = 0; i < 30; i++) budget.update(new Vector3(50, 1.7, 0), 0.05);
    expect(casting(lights)).toEqual([4, 5]);
    expect(lights[5]!.shadow.intensity).toBe(1);
  });

  it('settles at once after a jump, and keeps still between two equal lights', () => {
    const lights = row();
    const budget = new ShadowBudget(lights, 1);
    budget.settle(new Vector3(40, 1.7, 0));
    expect(casting(lights)).toEqual([4]);
    budget.settle(new Vector3(35.2, 1.7, 0));
    budget.settle(new Vector3(34.8, 1.7, 0));
    expect(casting(lights)).toEqual([4]);
  });

  it('refuses mixed kinds', () => {
    expect(() => new ShadowBudget<SpotLight | PointLight>([new SpotLight(), new PointLight()], 1)).toThrow();
  });
});

describe('steadySun', () => {
  it('moves by whole dots, and stays near the viewer', () => {
    const sun = new DirectionalLight();
    Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70 });
    sun.shadow.mapSize.set(1024, 1024);
    const towards = new Vector3(-110, 124, 112);
    const side = new Vector3(0, 1, 0).cross(towards).normalize();
    for (let i = 0; i < 40; i++) {
      const viewer = new Vector3(i * 0.37, i * 0.05, -i * 0.21);
      steadySun(sun, towards, viewer);
      const dots = sun.target.position.dot(side) / (140 / 1024);
      expect(Math.abs(dots - Math.round(dots))).toBeLessThan(1e-6);
      expect(sun.target.position.distanceTo(viewer)).toBeLessThan(0.2);
    }
  });
});
