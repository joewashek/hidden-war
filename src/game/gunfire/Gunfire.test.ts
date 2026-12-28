import { InstancedMesh, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { BulletMarks } from '@lib/effects/BulletMarks';
import { Particles } from '@lib/effects/Particles';
import { ShellCases } from '@lib/effects/ShellCases';
import { WEAPONS } from '../arms/weapons';
import { Gunfire } from './Gunfire';
import { SURFACES, type Surface } from './surfaces';

const ground = { heightAt: () => 0 };
const UP = new Vector3(0, 1, 0);
const AHEAD = new Vector3(0, 0, -1);
const BACK = new Vector3(0, 0, 1);

describe('Gunfire', () => {
  it('keeps to its limits in a long fight, and everything but marks and cases goes away', () => {
    const gunfire = new Gunfire({ ground });
    const kinds = Object.keys(SURFACES) as Surface[];
    for (let i = 0; i < 600; i++) {
      gunfire.shoot(new Vector3(0, 1.5, 0), AHEAD, WEAPONS.thompson!.look);
      gunfire.hit(kinds[i % 4]!, new Vector3(0, 1.5, -5), BACK, AHEAD);
      gunfire.eject({ place: new Vector3(0, 1.4, 0), velocity: new Vector3(1, 1, 0), along: AHEAD, length: 0.02, radius: 0.006 });
      gunfire.update(0.02);
    }
    const particles = gunfire.children.filter((child) => child instanceof Particles);
    const instanced = gunfire.children.filter((child) => child instanceof InstancedMesh);
    expect(particles.reduce((sum, one) => sum + one.alive, 0)).toBeGreaterThan(50);
    expect(particles.reduce((sum, one) => sum + one.alive, 0)).toBeLessThanOrEqual(560);
    for (const one of instanced) expect(one.count).toBeLessThanOrEqual(250);
    for (let i = 0; i < 200; i++) gunfire.update(0.02);
    expect(particles.every((one) => one.alive === 0)).toBe(true);
    expect(instanced.every((one) => one.count > 0)).toBe(true);
    gunfire.dispose();
  });
});

describe('ShellCases', () => {
  it('fall, and lie on the ground on their side', () => {
    const cases = new ShellCases({ ground });
    cases.throw(new Vector3(0, 1.4, 0), new Vector3(2, 1.5, 0), UP, 0.057, 0.006);
    for (let i = 0; i < 300; i++) cases.update(0.02);
    const { elements } = cases.matrixWorld.clone().fromArray(cases.instanceMatrix.array);
    expect(elements[13]).toBeCloseTo(0.006, 3);
    expect(Math.abs(elements[5]!)).toBeLessThan(0.001); // its length has no part upwards
    expect(elements[12]).toBeGreaterThan(0.5);
  });
});

describe('BulletMarks', () => {
  it('lie on the surface, facing out of it', () => {
    const marks = new BulletMarks(3);
    for (let i = 0; i < 5; i++) marks.mark('metal', new Vector3(i, 1, -5), BACK, 0.1);
    expect(marks.count).toBe(3);
    const { elements } = marks.matrixWorld.clone().fromArray(marks.instanceMatrix.array);
    expect(elements[14]).toBeCloseTo(-4.997);
    expect(elements[10]).toBeGreaterThan(0);
  });
});
