import { readFileSync } from 'node:fs';
import { DataTexture, Material, Mesh, Vector3, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { CharacterMotor, DEFAULT_MOTOR_SETTINGS } from '../player/CharacterMotor';
import { CliffFaces } from './CliffFaces';
import { HeightField } from './HeightField';
import { River, riverCourse } from './River';

const folder = 'public/assets/terrain/';
const file = readFileSync(`${folder}vemork.bin`);
const measured = new HeightField({ ...JSON.parse(readFileSync(`${folder}vemork.json`, 'utf8')), samples: new Uint16Array(file.buffer, file.byteOffset, file.byteLength / 2) });
const { points } = JSON.parse(readFileSync(`${folder}vemork-river.json`, 'utf8')) as { points: [number, number, number][] };
const course = riverCourse(points, 3.6);
const field = measured.withChannel(course);
const cliffs = new CliffFaces(field, { material: new Material(), area: { minX: 0, maxX: 500, minZ: -400, maxZ: -50 }, reach: 150 });
const river = new River({ course, snow: new DataTexture() });

describe('CliffFaces', () => {
  it('builds near the viewer, quickly, and lets go of what is left behind', () => {
    const viewer = new Vector3(318, field.heightAt(318, -266), -266);
    const started = performance.now();
    cliffs.update(viewer, Infinity);
    const [built] = cliffs.built;
    expect(built).toBeGreaterThan(3);
    expect((performance.now() - started) / built).toBeLessThan(120);
    const triangles = (cliffs.children as Mesh<BufferGeometry>[]).reduce((sum, { geometry }) => sum + geometry.index!.count / 3, 0);
    expect(triangles).toBeGreaterThan(5000);
    expect(triangles).toBeLessThan(250_000);
    cliffs.update(new Vector3(-1500, 500, 1500));
    expect(cliffs.built[0]).toBe(0);
  });

  it('stands out from steep ground by a little, and never sinks into it', () => {
    for (let x = 200; x < 420; x += 7) {
      for (let z = -330; z < -230; z += 7) {
        const { place, share } = cliffs.faceAt(x, z);
        const away = place.distanceTo(new Vector3(x, field.heightAt(x, z), z));
        expect(away).toBeLessThan(5);
        if (share === 1) expect(place.y).toBeGreaterThanOrEqual(field.heightAt(x, z) - 0.01);
      }
    }
  });

  it('keeps the eyes in front of the rock, wherever someone walks or slides', () => {
    cliffs.update(new Vector3(318, field.heightAt(318, -266), -266), Infinity);
    let moved = 0;
    let inside = 0;
    for (let x = 270; x < 370; x += 2.3) {
      for (let z = -310; z < -230; z += 2.3) {
        const eye = new Vector3(x, field.heightAt(x, z) + 1.7, z);
        const before = eye.clone();
        cliffs.clearView(eye, 0.2);
        if (eye.distanceTo(before) < 0.01) continue;
        moved++;
        // Once out, nothing is left to do
        const again = eye.clone();
        cliffs.clearView(again, 0.19);
        if (again.distanceTo(eye) > 0.05) inside++;
      }
    }
    expect(moved).toBeGreaterThan(50);
    expect(inside / moved).toBeLessThan(0.02);
  });
});

describe('River', () => {
  it('only runs downhill, along low ground', () => {
    for (let i = 1; i < points.length; i++) expect(points[i]![2]).toBeLessThanOrEqual(points[i - 1]![2]);
    for (const [x, z, y] of points) expect(Math.abs(measured.heightAt(x, z) - y)).toBeLessThan(3.5);
  });

  it('lies in its channel: no ground sticks out of the open water, and the banks hold it', () => {
    const wrong = { above: 0, spills: 0, water: 0 };
    for (let i = 3; i < course.length - 3; i++) {
      const [a, p, b] = [course[i - 1]!, course[i]!, course[i + 1]!];
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      const at = (s: number) => [p.x - ((b.z - a.z) / length) * s, p.z + ((b.x - a.x) / length) * s] as const;
      for (let s = -p.half + 1; s <= p.half - 1; s += 0.5) {
        if (!river.inWater(at(s)[0], p.level - 1, at(s)[1])) continue;
        wrong.water++;
        if (field.heightAt(...at(s)) > p.level - 0.02) wrong.above++;
      }
      for (const side of [-1, 1]) if (field.heightAt(...at(side * (p.half + 1.6))) < p.level + 0.13) wrong.spills++;
    }
    expect(wrong.water).toBeGreaterThan(1500);
    expect(wrong.above / wrong.water).toBeLessThan(0.01);
    expect(wrong.spills / course.length).toBeLessThan(0.03);
  });

  it('leaves the ground away from the river as measured', () => {
    for (const [x, z] of [[0, 0], [200, -230], [150, -620], [900, -600]] as const) expect(field.heightAt(x, z)).toBe(measured.heightAt(x, z));
  });

  it('has both calm stretches and rapids', () => {
    const rush = river.course.map((point) => point.rush);
    expect(rush.filter((value) => value < 0.2).length).toBeGreaterThan(rush.length * 0.25);
    expect(rush.filter((value) => value > 0.8).length).toBeGreaterThan(rush.length * 0.04);
  });

  it('is part ice and part open water, and ends at its banks', () => {
    let ice = 0;
    let open = 0;
    for (const { x, z, level } of course.slice(5, -5)) {
      if (river.iceAt(x, z) > level) ice++;
      if (river.inWater(x, level - 0.1, z)) open++;
      expect(river.distanceTo(x, z)).toBeLessThan(2);
    }
    expect(ice + open).toBe(course.length - 10);
    expect(open).toBeGreaterThan(course.length * 0.15);
    expect(river.distanceTo(0, 0)).toBe(Infinity);
    expect(river.iceAt(0, 0)).toBe(-Infinity);
  });
});

it('leaves the way up to the plant open', () => {
  // The easiest line in docs/missions/vemork.md, from the river to the plant
  const ground = { heightAt: (x: number, z: number) => Math.max(field.heightAt(x, z), river.iceAt(x, z)) };
  const motor = new CharacterMotor(ground, { ...DEFAULT_MOTOR_SETTINGS, maxSlope: 52 }, { obstacles: cliffs.resolve });
  motor.teleport(200, -248);
  for (const [x, z] of [[195, -199], [146, -193], [98, -158], [49, -109], [0, -60]] as const) {
    let steps = 0;
    for (; steps < 60 * 90 && Math.hypot(motor.position.x - x, motor.position.z - z) > 1.5; steps++) {
      motor.update(1 / 60, { move: new Vector3(x - motor.position.x, 0, z - motor.position.z).normalize(), stance: 'standing', sprint: false, jump: false });
    }
    expect(Math.hypot(motor.position.x - x, motor.position.z - z), `${x}, ${z}`).toBeLessThan(1.6);
  }
});
