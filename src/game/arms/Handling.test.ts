import { describe, expect, it } from 'vitest';
import { Handling, type Wishes } from './Handling';
import type { Mechanism } from './weapons';

const READY: Wishes = { raised: true, aim: false, trigger: false };
const make = (fire: Mechanism['fire'] = 'auto', rounds = 20) =>
  new Handling({ raise: 0.5, aim: 0.3, reload: 2.8, cycle: 1 }, { rounds, rate: 600, fire });

/** Plays some seconds in small steps and returns the shots. */
function play(gun: Handling, seconds: number, wishes: Partial<Wishes> = {}, step = 1 / 60): number {
  let shots = 0;
  for (let t = 0; t < seconds - 1e-9; t += step) shots += gun.update(step, { ...READY, ...wishes });
  return shots;
}

describe('Handling', () => {
  it('fires at its rate, whatever the frame rate, until it is empty', () => {
    for (const step of [1 / 144, 1 / 60, 1 / 8]) {
      const gun = make();
      play(gun, 1);
      play(gun, 0.25, { trigger: true }, step);
      const shots = play(gun, 1, { trigger: true }, step);
      expect(shots, `${step}`).toBeGreaterThanOrEqual(9);
      expect(shots, `${step}`).toBeLessThanOrEqual(11);
      play(gun, 3, { trigger: true }, step);
      expect(gun.rounds).toBe(0);
      expect(play(gun, 1, { trigger: true }, step)).toBe(0);
    }
  });

  it('fires once for each pull when it is not automatic', () => {
    const gun = make('single', 7);
    play(gun, 1);
    expect(play(gun, 1, { trigger: true })).toBe(1);
    play(gun, 0.2);
    expect(play(gun, 1, { trigger: true })).toBe(1);
    expect(gun.rounds).toBe(5);
  });

  it('fires once for a quick tap', () => {
    for (const fire of ['auto', 'single'] as const) {
      const gun = make(fire);
      play(gun, 1);
      expect(gun.update(1 / 60, { ...READY, trigger: true }) + play(gun, 1), fire).toBe(1);
    }
  });

  it('fires only when up and with nothing else going on', () => {
    const gun = make();
    expect(play(gun, 0.45, { trigger: true })).toBe(0);
    play(gun, 0.4, { trigger: true });
    gun.reload();
    expect(play(gun, 2.7, { trigger: true })).toBe(0);
    expect(gun.reloading).toBeDefined();
    play(gun, 0.2);
    expect([gun.reloading, gun.rounds]).toEqual([undefined, 20]);
  });

  it('takes the gun from the eye before reloading or lowering', () => {
    const gun = make();
    play(gun, 1, { aim: true, trigger: true });
    expect(gun.aimed).toBe(1);
    gun.reload();
    gun.update(0.1, { ...READY, aim: true });
    expect([gun.reloading, gun.raised]).toEqual([undefined, 1]);
    play(gun, 0.4, { aim: true });
    expect([gun.aimed, gun.reloading !== undefined]).toEqual([0, true]);
    play(gun, 3.2, { aim: true });
    expect(gun.aimed).toBe(1);
    gun.update(0.1, { ...READY, raised: false });
    expect(gun.raised).toBe(1);
    play(gun, 1, { raised: false });
    expect(gun.raised).toBe(0);
  });

  it('does not reload a full magazine, and finishes a reload once begun', () => {
    const gun = make();
    play(gun, 1);
    gun.reload();
    play(gun, 0.1);
    expect(gun.reloading).toBeUndefined();
    play(gun, 0.5, { trigger: true });
    gun.reload();
    play(gun, 0.5);
    play(gun, 1, { raised: false });
    expect(gun.reloading).toBeGreaterThan(1);
    expect(gun.raised).toBe(1);
    play(gun, 3, { raised: false });
    expect([gun.rounds, gun.raised]).toEqual([20, 0]);
  });

  it('needs its bolt worked after every shot but the last', () => {
    const gun = make('bolt', 3);
    play(gun, 1, { aim: true });
    expect(play(gun, 0.5, { aim: true, trigger: true })).toBe(1);
    play(gun, 0.3, { aim: true });
    expect([gun.aimed, gun.cycling !== undefined]).toEqual([0, true]); // taken from the eye for it
    expect(play(gun, 0.8, { aim: true, trigger: true })).toBe(0);
    play(gun, 1, { aim: true });
    expect(gun.aimed).toBe(1);
    expect(play(gun, 0.3, { trigger: true })).toBe(1);
    play(gun, 3);
    expect(play(gun, 0.3, { trigger: true })).toBe(1);
    play(gun, 1);
    expect([gun.rounds, gun.cycling]).toEqual([0, undefined]);
    gun.reload();
    play(gun, 3);
    expect([gun.rounds, play(gun, 0.3, { trigger: true })]).toEqual([3, 1]);
  });

  it('clicks when empty: once as it runs dry, and once for each pull', () => {
    const clicks = (gun: Handling, seconds: number, trigger: boolean) => {
      let count = 0;
      for (let i = 0; i < seconds * 60; i++) {
        gun.update(1 / 60, { ...READY, trigger });
        if (gun.clicked) count++;
      }
      return count;
    };
    for (const [fire, whenDry] of [['auto', 1], ['single', 0], ['bolt', 0]] as const) {
      const gun = make(fire, 1);
      expect(clicks(gun, 1, false), fire).toBe(0);
      expect(clicks(gun, 1, true), fire).toBe(whenDry);
      expect(gun.rounds).toBe(0);
      expect(clicks(gun, 0.5, false), fire).toBe(0);
      expect(clicks(gun, 1, true), fire).toBe(1);
      clicks(gun, 0.5, false);
      gun.update(1 / 60, { ...READY, trigger: true }); // a quick tap
      expect(clicks(gun, 0.5, false), fire).toBe(1);
      gun.reload();
      expect(clicks(gun, 2, true), fire).toBe(0);
    }
  });

  it('still needs its bolt worked after being put away', () => {
    const gun = make('bolt', 3);
    play(gun, 1);
    play(gun, 0.2, { trigger: true });
    gun.putAway();
    play(gun, 0.7);
    expect(gun.cycling).toBeDefined();
  });
});
