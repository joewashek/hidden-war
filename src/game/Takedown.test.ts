import { Object3D, PerspectiveCamera, Vector3 } from 'three';
import { beforeAll, beforeEach, expect, test, vi } from 'vitest';
import type { Blood } from '@lib/effects/Blood';
import type { FirstPersonController } from '@lib/player/FirstPersonController';
import { Arms } from './arms/Arms';
import { HandsOn } from './arms/HandsOn';
import { Guard } from './Guard';
import { loadTestGltf } from './loadTestGltf';
import { loadTestModel } from './soldier/loadTestModel';
import type { SoldierModel } from './soldier/Soldier';
import { Takedown } from './Takedown';

const camera = new PerspectiveCamera();
const feet = new Vector3();
const blood = { spurt: vi.fn(), stain: vi.fn(), wipe: vi.fn(), update: vi.fn() };
let model: SoldierModel;
let arms: Arms;
let hands: HandsOn;
let guard: Guard;
let takedown: Takedown;
let wall = false;

beforeAll(async () => {
  model = await loadTestModel();
  const [body, moves, knife, colt] = await Promise.all(['arms', 'arms-moves', 'knife', 'colt'].map(loadTestGltf));
  arms = new Arms(body!.scene, moves!.animations, new Map<string, Object3D>([['knife', knife!.scene], ['colt', colt!.scene]]));
});

/** The player looks along `yaw`: 0 is along -z. He looks along +z. */
const stand = (x: number, z: number, yaw = Math.PI) => {
  feet.set(x, 0, z);
  camera.position.set(x, 1.7, z);
  camera.rotation.set(0, yaw, 0);
  camera.updateMatrixWorld();
};
const run = (seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 60) {
    hands.update(1 / 60);
    arms.update(1 / 60, camera);
    guard.update(1 / 60);
    takedown.update(1 / 60);
  }
};
const hold = (name: string) => {
  arms.hold(name);
  for (let i = 0; i < 60; i++) arms.update(0.02, camera);
};

beforeEach(() => {
  vi.clearAllMocks();
  wall = false;
  guard = new Guard(model, { post: { x: 0, z: 0, yaw: 0 }, ground: { heightAt: () => 0 }, blocksSight: () => false, findPath: (_, to) => [to] });
  hands = new HandsOn(arms, { place: () => {} } as unknown as FirstPersonController, camera);
  takedown = new Takedown({ arms, hands, camera, feet, guards: [guard], blood: blood as unknown as Blood, blocksSight: () => wall });
  arms.onTask = (event) => takedown.onTask(event);
  stand(0, -1.1);
  hold('knife');
});

test('only from close behind, looking at him, with the knife up and nothing in between', () => {
  expect(takedown.within).toBe(guard);
  stand(0, -2.5);
  expect(takedown.within).toBeUndefined();
  stand(0, 1.1, 0); // face to face
  expect(takedown.within).toBeUndefined();
  stand(1.1, 0, Math.PI / 2); // beside him
  expect(takedown.within).toBeUndefined();
  stand(0, -1.1, 0); // back to back
  expect(takedown.within).toBeUndefined();
  stand(0, -1.1);
  feet.y = 2;
  expect(takedown.within).toBeUndefined();
  feet.y = 0;
  wall = true;
  expect(takedown.within).toBeUndefined();
  wall = false;
  hold('colt');
  expect(takedown.within).toBeUndefined();
  expect(takedown.start()).toBe(false);
});

test('not once he is certain of the player', () => {
  guard.sentry.state = 'alert';
  expect(takedown.within).toBeUndefined();
});

test('he is out of the game at once, bleeds after the cut, and ends up on the ground', () => {
  expect(takedown.start()).toBe(true);
  expect([guard.down, hands.busy, takedown.start()]).toEqual([true, true, false]);
  run(0.8);
  expect(blood.spurt).not.toHaveBeenCalled();
  expect(guard.soldier.throatNow().y).toBeGreaterThan(1.3);
  run(0.3);
  expect(blood.spurt).toHaveBeenCalled();
  run(4);
  expect(guard.soldier.throatNow().y).toBeLessThan(0.4);
  expect(blood.stain).toHaveBeenCalled();
  expect([hands.busy, arms.ready]).toEqual([false, 'knife']);
  expect(takedown.within).toBeUndefined();
});

test('the blade is at his throat when it cuts', () => {
  takedown.start();
  let gap = Infinity;
  arms.onTask = (event, knife) => {
    if (event === 'slit') {
      guard.soldier.updateMatrixWorld(true);
      const throat = guard.soldier.throatNow();
      for (let along = 0.05; along < 0.22; along += 0.01) gap = Math.min(gap, knife!.localToWorld(new Vector3(0, 0, along)).distanceTo(throat));
    }
    takedown.onTask(event);
  };
  run(1.2);
  expect(gap).toBeLessThan(0.05);
});

test('a reset lets him stand again', () => {
  takedown.start();
  run(1);
  hands.cancel();
  takedown.reset();
  guard.reset();
  run(3);
  expect(guard.down).toBe(false);
  expect(guard.soldier.throatNow().y).toBeGreaterThan(1.35);
});
