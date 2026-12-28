import { describe, expect, it } from 'vitest';
import { Recoil } from './Recoil';
import { WEAPONS } from './weapons';

const { recoil, spread, rate } = WEAPONS.thompson!;
const make = () => new Recoil(recoil, spread, () => 0.5);
const DEG = Math.PI / 180;

/** Fires a burst and waits. Returns how far the view has climbed, in degrees. */
function burst(gun: Recoil, shots: number, wait = 0, aimed = 1, step = 0.01): number {
  let up = 0;
  const run = (seconds: number) => { for (let t = 0; t < seconds - 1e-9; t += step) up += gun.update(step).up; };
  for (let i = 0; i < shots; i++) {
    gun.shoot(aimed);
    run(60 / rate);
  }
  run(wait);
  return up / DEG;
}

describe('Recoil', () => {
  it('punishes long bursts: each shot kicks harder and lands wider', () => {
    const short = make();
    const long = make();
    expect(burst(long, 20) / 20).toBeGreaterThan((burst(short, 3) / 3) * 1.5);
    expect(long.cone(1, 0)).toBeGreaterThan(short.cone(1, 0) * 1.7);
  });

  it('leaves the player to bring most of it down', () => {
    const climb = burst(make(), 20);
    const left = burst(make(), 20, 3);
    expect(left).toBeLessThan(climb);
    expect(left).toBeGreaterThan(climb * 0.5);
  });

  it('does not drag the aim below where the player has pulled it', () => {
    const gun = make();
    burst(gun, 10);
    gun.update(0.01, 1); // more than it ever climbed
    expect(burst(gun, 0, 2)).toBeCloseTo(0, 1);
  });

  it('is steady again after a pause', () => {
    const gun = make();
    burst(gun, 20, recoil.pause + recoil.calms + 0.1);
    expect(gun.heat).toBe(0);
    expect(gun.cone(1, 0)).toBeCloseTo(spread.aimed * DEG);
  });

  it('is worse from the hip and on the move', () => {
    expect(burst(make(), 5, 0, 0)).toBeGreaterThan(burst(make(), 5, 0, 1));
    expect(make().cone(0, 0)).toBeGreaterThan(make().cone(1, 0));
    expect(make().cone(1, 1)).toBeGreaterThan(make().cone(1, 0));
  });
});
