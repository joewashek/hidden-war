import { expect, test } from 'vitest';
import { BUILDS, FACE_TRAITS, HEIGHTS, randomLook, seeded } from './SoldierLook';

test('the same seed gives the same man, and another seed a different one', () => {
  expect(randomLook(seeded(7))).toEqual(randomLook(seeded(7)));
  expect(randomLook(seeded(7))).not.toEqual(randomLook(seeded(8)));
});

test('random men stay within limits and cover every height and build', () => {
  const random = seeded(1);
  const men = Array.from({ length: 200 }, () => randomLook(random));

  for (const man of men) {
    for (const trait of [...FACE_TRAITS, 'skinTone'] as const) expect(Math.abs(man[trait])).toBeLessThanOrEqual(1);
  }
  expect(new Set(men.map((man) => man.height))).toEqual(new Set(Object.keys(HEIGHTS)));
  expect(new Set(men.map((man) => man.build))).toEqual(new Set(Object.keys(BUILDS)));
});
