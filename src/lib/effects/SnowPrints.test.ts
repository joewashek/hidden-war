import { Matrix4, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { BOOT, SnowPrints } from './SnowPrints';

const slope = { heightAt: (x: number, z: number) => x * 0.5 + z * 0.2 };

test('prints lie on the slope with the toe ahead', () => {
  const prints = new SnowPrints({ ground: slope, shape: BOOT, most: 4 });
  prints.press(3, 2, Math.PI / 2); // towards -x
  const place = new Matrix4();
  prints.getMatrixAt(0, place);
  expect(place.determinant()).toBeCloseTo(1, 4);
  for (const [x, z] of [[0, 0], [0, -0.2], [0.1, 0.2]] as const) {
    const point = new Vector3(x, 0, z).applyMatrix4(place);
    expect(point.y - slope.heightAt(point.x, point.z)).toBeCloseTo(0.0092, 3);
  }
  expect(new Vector3(0, 0, -0.2).applyMatrix4(place).x).toBeLessThan(2.85);
  prints.dispose();
});

test('the oldest print makes way for the newest', () => {
  const prints = new SnowPrints({ ground: slope, shape: BOOT, most: 4 });
  for (let i = 0; i < 6; i++) prints.press(i, 0, 0, i % 2 ? 'left' : 'right');
  expect(prints.count).toBe(4);
  const at = (i: number) => {
    const place = new Matrix4();
    prints.getMatrixAt(i, place);
    return Math.round(place.elements[12]!);
  };
  expect([at(0), at(1), at(2), at(3)]).toEqual([4, 5, 2, 3]);
  prints.wipe();
  expect(prints.count).toBe(0);
  prints.dispose();
});
