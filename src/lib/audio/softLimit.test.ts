import { expect, it } from 'vitest';
import { softLimit } from './softLimit';

it('changes nothing quiet, and never lets anything past 1', () => {
  for (const value of [0, 0.1, -0.5, 0.75]) expect(softLimit(value)).toBe(value);
  let before = 0.75;
  for (let value = 0.8; value < 4; value += 0.1) {
    expect(softLimit(value)).toBeGreaterThanOrEqual(before);
    expect(softLimit(value)).toBeLessThanOrEqual(1);
    expect(softLimit(-value)).toBe(-softLimit(value));
    before = softLimit(value);
  }
});
