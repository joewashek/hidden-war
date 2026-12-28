import { HemisphereLight, SpotLight, Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import { NavGrid } from '../navigation/NavGrid';
import { CharacterMotor, type Stance } from '../player/CharacterMotor';
import { lightLevel } from './lightLevel';
import { sightBlocker } from './lineOfSight';
import { PlayerPresence } from './PlayerPresence';
import { Sentry } from './Sentry';

const DT = 1 / 60;
const flat = { heightAt: () => 0 };
const open = sightBlocker([]);
const STANCES: Stance[] = ['standing', 'crouching', 'prone'];

/** A sentry at the origin facing +z, and a player who walks towards him. */
function approach(options: {
  from: [x: number, z: number]; stance?: Stance; sprint?: boolean; light?: number; wait?: number; stopAt?: number;
}) {
  const { from, stance = 'standing', sprint = false, light = 1, wait = 0, stopAt = 0.5 } = options;
  const sentry = new Sentry(new Vector3(0, 1.65, 0), 0);
  for (let t = 0; t < wait; t += DT) sentry.update(DT, undefined, open);
  const motor = new CharacterMotor(flat);
  motor.teleport(...from);
  const presence = new PlayerPresence();
  presence.light = light;
  const result = { sentry, heardAt: 0, seenAt: 0, alertAt: 0, noticed: 0, closest: Infinity };
  for (let t = 0; t < 60; t += DT) {
    const distance = Math.hypot(motor.position.x, motor.position.z);
    result.closest = Math.min(result.closest, distance);
    if (distance <= stopAt || result.alertAt > 0) break;
    const move = new Vector3(-motor.position.x, 0, -motor.position.z).normalize();
    motor.update(DT, { move, stance, sprint, jump: false });
    presence.update(DT, motor, stance);
    sentry.update(DT, presence, open);
    const now = Math.hypot(motor.position.x, motor.position.z);
    if (sentry.hears) result.heardAt ||= now;
    if (sentry.sees) result.seenAt ||= now;
    if (sentry.state === 'alert') result.alertAt ||= now;
    result.noticed = Math.max(result.noticed, sentry.awareness);
  }
  return result;
}

describe('acceptance criteria', () => {
  // Whatever way he happens to be glancing when the player sets off.
  const moments = [0, 3, 6, 9, 12, 15];

  test.each(STANCES)('walking up in front gets you seen: %s', (stance) => {
    for (const wait of moments) {
      for (const light of [0, 0.15, 0.5, 1]) {
        expect(approach({ from: [0, 15], stance, light, wait }).alertAt).toBeGreaterThan(1);
      }
    }
  });

  test('walking up behind him is heard at 5 metres', () => {
    for (const wait of moments) {
      const { heardAt, sentry, alertAt } = approach({ from: [0, -12], wait });
      expect(heardAt).toBeGreaterThan(4.9);
      expect(heardAt).toBeLessThanOrEqual(5);
      expect(Math.abs(sentry.bodyYaw)).toBeGreaterThan(1); // he turned round
      expect(alertAt).toBeGreaterThan(0.5);
    }
  });

  test.each(['crouching', 'prone'] as const)('sneaking up behind him goes unnoticed: %s', (stance) => {
    for (const wait of moments) {
      for (const x of [-3, 0, 3]) {
        const { closest, noticed } = approach({ from: [x, -8], stance, wait });
        expect(closest).toBeLessThanOrEqual(0.5);
        expect(noticed).toBe(0);
      }
    }
  });
});

test('running is heard from further away than walking', () => {
  expect(approach({ from: [0, -20], sprint: true }).heardAt).toBeGreaterThan(11.5);
});

test('darkness and low stances shorten his sight, and darkness narrows it', () => {
  const sentry = new Sentry(new Vector3(0, 1.65, 0), 0);
  const range = (light: number, stance: Stance, speed = 2) => sentry.sightRange({ light, stance, speed });
  expect(range(0, 'standing')).toBeLessThan(range(1, 'standing') / 4);
  expect(range(0.5, 'prone')).toBeLessThan(range(0.5, 'crouching'));
  expect(range(0.5, 'crouching')).toBeLessThan(range(0.5, 'standing'));
  expect(range(0.5, 'standing', 0)).toBeLessThan(range(0.5, 'standing'));
  const side = [8 * Math.sin(0.85), 8 * Math.cos(0.85)] as const; // about 49 degrees off
  expect(sentry.inView(...side, 1)).toBe(true);
  expect(sentry.inView(...side, 0)).toBe(false);
});

test('a noise makes him look but not raise the alarm, and he settles again', () => {
  const sentry = new Sentry(new Vector3(0, 1.65, 0), 0);
  const motor = new CharacterMotor(flat);
  motor.teleport(0, -4);
  const presence = new PlayerPresence();
  presence.update(DT, motor, 'standing');
  presence.noise = 5;
  sentry.update(DT, presence, open);
  expect(sentry.state).toBe('suspicious');
  for (let t = 0; t < 1.5; t += DT) sentry.update(DT, undefined, open);
  expect(Math.abs(sentry.bodyYaw + sentry.headYaw)).toBeGreaterThan(2.3);
  for (let t = 0; t < 10; t += DT) sentry.update(DT, undefined, open);
  expect(sentry.state).toBe('calm');
  expect(sentry.bodyYaw).toBeCloseTo(0);
});

test('after losing an intruder he searches, then goes back to his post', () => {
  const { sentry } = approach({ from: [0, 10] });
  expect(sentry.state).toBe('alert');
  for (let t = 0; t < 6.5; t += DT) sentry.update(DT, undefined, open);
  expect(sentry.state).toBe('searching');
  for (let t = 0; t < 10; t += DT) sentry.update(DT, undefined, open);
  expect(sentry.state).toBe('calm');
});

test('landing from a jump makes a noise, standing still does not', () => {
  const motor = new CharacterMotor(flat);
  motor.teleport(0, 0);
  const presence = new PlayerPresence();
  const run = (jump: boolean) => {
    motor.update(DT, { move: new Vector3(), stance: 'standing', sprint: false, jump });
    presence.update(DT, motor, 'standing');
    return presence.noise;
  };
  expect(run(false)).toBe(0);
  run(true);
  let loudest = 0;
  for (let i = 0; i < 90; i++) loudest = Math.max(loudest, run(false));
  expect(loudest).toBe(8);
  expect(run(false)).toBe(0);
});

test('boxes and rising ground block sight, wire fences do not', () => {
  const crate = { minX: -1, maxX: 1, minZ: 4, maxZ: 5, maxY: 1 };
  const eye = new Vector3(0, 1.65, 0);
  const blocked = sightBlocker([crate]);
  expect(blocked(eye, new Vector3(0, 0.3, 6))).toBe(true);
  expect(blocked(eye, new Vector3(0, 1.6, 6))).toBe(false);
  expect(blocked(eye, new Vector3(3, 0.3, 6))).toBe(false);
  expect(sightBlocker([{ ...crate, maxY: 3, seeThrough: true }])(eye, new Vector3(0, 0.3, 6))).toBe(false);
  const drift = sightBlocker([], { heightAt: (_x, z) => (z > 4 && z < 6 ? 1.2 : 0) });
  expect(drift(eye, new Vector3(0, 0.2, 8))).toBe(true);
  expect(drift(eye, new Vector3(0, 1.6, 8))).toBe(false);
});

test('light level follows the lamp, its cone and its shadows', () => {
  const lamp = new SpotLight(0xffffff, 75, 30, 0.8, 0.3, 2);
  lamp.position.set(0, 4, 0);
  lamp.target.position.set(0, 0, 0);
  lamp.castShadow = true;
  const night = new HemisphereLight(0x5f7fb5, 0x2c3a55, 0.5);
  const at = (x: number, y = 0.5, blocked = open) => lightLevel(new Vector3(x, y, 0), [lamp, night], blocked);
  expect(at(0)).toBe(1);
  expect(at(12)).toBeLessThan(0.2);
  expect(at(12)).toBeGreaterThan(0);
  const roof = sightBlocker([{ minX: -1, maxX: 1, minZ: -1, maxZ: 1, maxY: 2 }]);
  expect(at(0, 0.5, roof)).toBeCloseTo(at(12));
});

describe('on the move', () => {
  const crate = { minX: -1, maxX: 1, minZ: 4, maxZ: 5, maxY: 3 };
  const nav = new NavGrid([crate], { halfExtent: 20 });
  const blocked = sightBlocker([crate]);
  const walker = (patrol?: { x: number; z: number; wait?: number }[]) =>
    new Sentry(new Vector3(0, 1.65, 0), 0, undefined, {
      ground: flat, findPath: (from, to) => nav.findPath(from, to), patrol,
    });
  const noiseAt = (x: number, z: number) => ({
    position: new Vector3(x, 0, z), body: [new Vector3(x, 1, z)], stance: 'standing' as const,
    speed: 0, noise: 20, light: 0,
  });

  test('patrols its stops in turn, going round obstacles', () => {
    const stops = [{ x: 0, z: 9, wait: 1 }, { x: 8, z: 0, wait: 1 }];
    const sentry = walker(stops);
    const visits: number[] = [];
    for (let t = 0; t < 60; t += DT) {
      sentry.update(DT, undefined, blocked);
      const { x, z } = sentry.eye;
      expect(x > crate.minX && x < crate.maxX && z > crate.minZ && z < crate.maxZ).toBe(false);
      const at = stops.findIndex((stop) => Math.hypot(stop.x - x, stop.z - z) < 0.3);
      if (at >= 0 && visits.at(-1) !== at) visits.push(at);
    }
    expect(visits.slice(0, 4)).toEqual([0, 1, 0, 1]);
  });

  test('goes to look where a noise came from, then returns to its post', () => {
    const sentry = walker();
    sentry.update(DT, noiseAt(0, 9), blocked);
    let closest = Infinity;
    for (let t = 0; t < 40; t += DT) {
      sentry.update(DT, undefined, blocked);
      closest = Math.min(closest, Math.hypot(sentry.eye.x, sentry.eye.z - 9));
    }
    expect(closest).toBeLessThan(0.3);
    expect(sentry.state).toBe('calm');
    expect(Math.hypot(sentry.eye.x, sentry.eye.z)).toBeLessThan(0.3);
    expect(sentry.bodyYaw % (2 * Math.PI)).toBeCloseTo(0, 1);
  });

  test('comes after an intruder he has seen, but stops short of him', () => {
    const sentry = walker();
    const intruder = { ...noiseAt(6, 6), noise: 0, light: 1 };
    for (let t = 0; t < 10; t += DT) sentry.update(DT, intruder, blocked);
    expect(sentry.state).toBe('alert');
    const distance = Math.hypot(sentry.eye.x - 6, sentry.eye.z - 6);
    expect(distance).toBeGreaterThan(1.2);
    expect(distance).toBeLessThan(1.5);
  });

  test.each([0, 4, 8, 12])('a crouching player can catch up with him on patrol unnoticed (%i s in)', (wait) => {
    const sentry = walker([{ x: 6, z: 18 }, { x: 6, z: -18 }]);
    for (let t = 0; t < 6 + wait * 0.5; t += DT) sentry.update(DT, undefined, open);
    const motor = new CharacterMotor(flat);
    const behind = sentry.bodyYaw + Math.PI;
    motor.teleport(sentry.eye.x + Math.sin(behind) * 3, sentry.eye.z + Math.cos(behind) * 3);
    const presence = new PlayerPresence();
    let distance = Infinity;
    for (let t = 0; t < 8 && distance > 0.6; t += DT) {
      const move = new Vector3(sentry.eye.x - motor.position.x, 0, sentry.eye.z - motor.position.z);
      distance = move.length();
      motor.update(DT, { move: move.normalize(), stance: 'crouching', sprint: false, jump: false });
      presence.update(DT, motor, 'crouching');
      sentry.update(DT, presence, open);
      expect(sentry.awareness).toBe(0);
    }
    expect(distance).toBeLessThanOrEqual(0.6);
  });
});
