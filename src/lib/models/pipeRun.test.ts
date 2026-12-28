import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { pipeRun } from './pipeRun';

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

describe('pipeRun', () => {
  it('fills the length between the ends and the corners', () => {
    const { straight, elbow } = pipeRun([v(0, 0, 0), v(3.2, 0, 0), v(3.2, 2.2, 0)]);
    expect(straight.reduce((sum, piece) => sum + piece.long!, 0)).toBeCloseTo(3.2 + 2.2 - 0.4);
    expect(elbow).toHaveLength(1);
  });

  it('turns an elbow from the way in to the way out', () => {
    const { elbow } = pipeRun([v(0, 0, 0), v(0, 0, -2), v(2, 0, -2)]);
    expect(v(1, 0, 0).applyQuaternion(elbow[0]!.facing!).distanceTo(v(0, 0, -1))).toBeCloseTo(0);
    expect(v(0, 1, 0).applyQuaternion(elbow[0]!.facing!).distanceTo(v(1, 0, 0))).toBeCloseTo(0);
  });

  it('refuses slanted corners and corners too close together', () => {
    expect(() => pipeRun([v(0, 0, 0), v(1, 0, 0), v(2, 1, 0)])).toThrow();
    expect(() => pipeRun([v(0, 0, 0), v(1, 0, 0), v(1, 0.3, 0), v(2, 0.3, 0)])).toThrow();
  });
});
