import { BoxGeometry, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { keepOutside } from './keepOutside';

const box = new BoxGeometry(2, 2, 2);
const moved = (x: number, y = 0, out = new Vector3(1, 0, 0)) => {
  const point = new Vector3(x, y, 0.1);
  keepOutside(point, out, 0.2, box, box.index!.array);
  return point;
};

describe('keepOutside', () => {
  it('leaves alone what is far enough away', () => {
    expect(moved(1.3).toArray()).toEqual([1.3, 0, 0.1]);
  });

  it('backs away from a surface that is too close', () => {
    expect(moved(1.05).x).toBeCloseTo(1.2, 2);
  });

  it('brings a point inside out the way it is told', () => {
    expect(moved(0.2).x).toBeCloseTo(1.2, 2);
    expect(moved(0.2, 0, new Vector3(-1, 0, 0)).x).toBeCloseTo(-1.2, 2);
  });
});
