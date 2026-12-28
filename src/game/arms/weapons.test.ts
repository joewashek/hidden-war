import { describe, expect, it } from 'vitest';
import { slideAt, type Slide } from './weapons';

const slide: Slide = { part: 'slide', back: -0.05, forward: 0, rests: 'forward', locksWhenEmpty: true, stroke: 0.1 };

describe('slideAt', () => {
  it('goes to the other end and back within one shot', () => {
    for (const rests of ['forward', 'back'] as const) {
      const at = (time: number) => slideAt({ ...slide, rests }, time, 5);
      const [rest, other] = rests === 'back' ? [-0.05, 0] : [0, -0.05];
      expect(at(0)).toBeCloseTo(rest);
      expect(at(0.05)).toBeCloseTo(other);
      expect(at(0.1)).toBeCloseTo(rest);
      expect(at(Infinity)).toBeCloseTo(rest);
    }
  });

  it('stays back when empty, if it does that', () => {
    expect(slideAt(slide, 1, 0)).toBe(-0.05);
    expect(slideAt({ ...slide, rests: 'back' }, 1, 0)).toBeCloseTo(-0.05);
    expect(slideAt({ ...slide, locksWhenEmpty: false }, 1, 0)).toBeCloseTo(0);
  });

  it('runs forward when it is let go', () => {
    const released = { ...slide, releasedAt: 1.8 };
    expect(slideAt(released, 5, 0, 1.7)).toBe(-0.05);
    expect(slideAt(released, 5, 0, 1.9)).toBe(0);
  });
});
