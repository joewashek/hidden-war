import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import type { NavPoint } from '@lib/navigation/NavGrid';
import { boxObstacles } from '@lib/player/boxObstacles';
import { CharacterMotor, DEFAULT_MOTOR_SETTINGS } from '@lib/player/CharacterMotor';
import { HeightField } from '@lib/terrain/HeightField';
import { riverCourse } from '@lib/terrain/River';
import { Falls } from '../player/Falls';
import { Health } from '../player/Health';
import { createObstacles, DOOR, FLOOR, GATE, HALT, inRoom, inTunnel, line, shapeGround, START, TUNNEL, WINDOW, withFloors, type Barrier } from './vemorkLayout';
import { GUARDS, MAX_SLOPE, navigation } from './vemorkGuards';

const folder = 'public/assets/terrain/';
const read = (name: string) => JSON.parse(readFileSync(`${folder}${name}.json`, 'utf8'));
const info = read('vemork');
const file = readFileSync(folder + info.data);
const measured = new HeightField({ ...info, samples: new Uint16Array(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)) });
const field = shapeGround(measured).withChannel(riverCourse(read('vemork-river').points, 3.6));
const ground = withFloors(field);
const railway: NavPoint[] = read('vemork-railway').points.map(([x, z]: number[]) => ({ x, z }));

/** Walks from place to place with the player's own way of moving. Returns where it got stuck, if it did. */
function walk(points: readonly NavPoint[], ...open: Barrier[]) {
  const obstacles = createObstacles(field);
  for (const barrier of open) obstacles.open(barrier, true);
  const motor = new CharacterMotor(ground, { ...DEFAULT_MOTOR_SETTINGS, maxSlope: MAX_SLOPE }, { obstacles: boxObstacles(obstacles.all) });
  const health = new Health();
  const falls = new Falls(motor, health);
  motor.teleport(points[0]!.x, points[0]!.z);
  const move = new Vector3();
  let seconds = 0;
  for (const to of points.slice(1)) {
    const away = () => Math.hypot(to.x - motor.position.x, to.z - motor.position.z);
    const patience = seconds + away() * 1.5 + 6;
    while (away() > 0.6) {
      move.set(to.x - motor.position.x, 0, to.z - motor.position.z).normalize();
      motor.update(1 / 60, { move, stance: 'standing', sprint: false, jump: false });
      falls.update();
      seconds += 1 / 60;
      if (seconds > patience) return { stuck: { to, at: motor.position.clone() }, wounds: health.wounds, seconds };
    }
  }
  return { stuck: undefined, wounds: health.wounds, seconds };
}

const toGate = railway.filter(({ x }) => x < 808 && x > GATE.x + 1).reverse();
const inside = { x: GATE.x - 4, z: GATE.z };
const yard = [inside, { x: 140, z: -6 }, { x: 100, z: -7 }, { x: 64, z: -14 }, { x: 46, z: -30 }, { x: TUNNEL.x, z: -34 }];
const tunnel = [{ x: TUNNEL.x, z: -34 }, { x: TUNNEL.x, z: -51 }, { x: 41, z: -55.5 }];
const out = [{ x: 41, z: -55.5 }, { x: 47, z: DOOR.z }, { x: 52, z: DOOR.z }];

describe('the raid at Vemork can be walked', () => {
  test('down into the gorge and up to the railway, without a wound', () => {
    expect(walk([START, ...line('Way down'), ...line('Crossing and climb')])).toMatchObject({ stuck: undefined, wounds: 0 });
  });

  test('along the railway, through the gate and to the tunnel, but only once the gate is open', () => {
    const route = [{ x: 808, z: -374 }, ...toGate, ...yard];
    expect(walk(route, 'gate')).toMatchObject({ stuck: undefined, wounds: 0 });
    expect(walk(route).stuck?.at.x).toBeGreaterThan(GATE.x);
  });

  test('through the tunnel into the room, and out by the door once it is open', () => {
    expect(walk([...tunnel, ...out], 'door')).toMatchObject({ stuck: undefined, wounds: 0 });
    expect(walk([...tunnel, ...out]).stuck?.at.x).toBeLessThan(DOOR.x);
  });

  test('in by the window', () => {
    const route = [{ x: WINDOW.x, z: WINDOW.z - 4 }, { x: WINDOW.x, z: WINDOW.z + 3 }];
    expect(walk(route, 'window').stuck).toBeUndefined();
    expect(walk(route).stuck).toBeDefined();
  });

  test('and away again, in time to be clear of a 30-second fuse', () => {
    const away = walk([...out.slice(-1), { x: 53, z: -44 }, { x: 53, z: -32 }, { x: 46, z: -27 }, { x: 64, z: -14 }, { x: 100, z: -7 }], 'door');
    expect(away.stuck).toBeUndefined();
    expect(away.seconds).toBeLessThan(28);
    expect(walk([{ x: 100, z: -7 }, { x: 140, z: -6 }, inside, ...[...toGate].reverse().filter(({ x }) => x < HALT.x)], 'gate').stuck).toBeUndefined();
  });
});

test('the room lies below the yard, and the ground never sticks up through its floor', () => {
  expect(ground.heightAt(TUNNEL.x, TUNNEL.z + 1) - FLOOR).toBeGreaterThan(7);
  for (let x = 20; x < 56; x += 0.5) {
    for (let z = -68; z < -38; z += 0.5) if (inRoom(x, z) || (inTunnel(x, z) && Math.abs(x - TUNNEL.x) < 0.6)) expect(field.heightAt(x, z)).toBeLessThan(ground.heightAt(x, z));
  }
});

test('every guard can walk his round, and nobody leaves by a closed gate', () => {
  const { findPath } = navigation(field, createObstacles(field));
  for (const { post, patrol = [] } of GUARDS) {
    let from: NavPoint = post;
    for (const stop of patrol) {
      const end = findPath(from, stop).at(-1)!;
      expect(Math.hypot(end.x - stop.x, end.z - stop.z), `${stop.x}, ${stop.z}`).toBeLessThan(0.1);
      from = stop;
    }
  }
  expect(findPath({ x: 100, z: -7 }, { x: 180, z: -14 }).at(-1)!.x).toBeLessThan(GATE.x);
});
