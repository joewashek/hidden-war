import { readFileSync } from 'node:fs';
import { AnimationMixer, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { expect, test } from 'vitest';
import { chooseFall, GAITS, mixMoves, stepRate } from './moves';

async function loadMoves() {
  const file = readFileSync('public/assets/models/soldier-moves.glb');
  const buffer = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;
  return new GLTFLoader().parseAsync(buffer, '');
}

test('legs and upper body each add up to one, whatever he is doing', () => {
  for (const mood of ['calm', 'suspicious', 'alert', 'searching'] as const) {
    for (const hold of ['slung', 'unsling', 'ready', 'aim', 'fire', 'reload'] as const) for (const speed of [0, 0.3, 1.1, 2.3, 3.4]) {
      const total = { legs: 0, body: 0 };
      for (const [name, weight] of Object.entries(mixMoves(speed, 0.6, mood, hold))) total[name.split('-')[0] as 'legs' | 'body'] += weight;
      expect(total.legs).toBeCloseTo(1);
      expect(total.body).toBeCloseTo(1);
    }
  }
});

test('he steps at the pace each animation was made for', () => {
  for (const { speed, period } of Object.values(GAITS)) expect(stepRate(speed)).toBeCloseTo(1 / period);
});

test.each([['walk', 0.12, 0.5], ['run', 0.08, 0.28]] as const)('the planted foot does not slide or sink in the %s', async (gait, from, to) => {
  const { scene, animations } = await loadMoves();
  const mixer = new AnimationMixer(scene);
  mixer.clipAction(animations.find((clip) => clip.name === `legs-${gait}`)!).play();
  const { speed, period } = GAITS[gait];
  const toe = scene.getObjectByName('toe_l')!;
  const ballAt = (time: number) => {
    mixer.setTime(time);
    scene.updateMatrixWorld(true);
    return toe.getWorldPosition(new Vector3());
  };
  const start = ballAt(from * period);
  for (let t = from; t <= to; t += 0.02) {
    const ball = ballAt(t * period);
    const slid = ball.z - start.z + speed * (t - from) * period;
    expect(Math.abs(slid)).toBeLessThan(0.03);
    expect(Math.abs(ball.y - 0.03)).toBeLessThan(0.02);
  }
});

test.each(['ready', 'port', 'aim', 'fire', 'reload'])('his hands stay on the rifle: %s', async (hold) => {
  const { scene, animations } = await loadMoves();
  const mixer = new AnimationMixer(scene);
  const clip = animations.find(({ name }) => name === `body-${hold}`)!;
  mixer.clipAction(clip).play();
  const rifle = scene.getObjectByName('rifle')!;
  // While he works the bolt, his right hand is meant to leave the grip.
  for (const hand of hold === 'fire' || hold === 'reload' ? ['hand_l'] : ['hand_l', 'hand_r']) {
    let start: Vector3 | undefined;
    for (let t = 0; t < 1; t += 0.05) {
      mixer.setTime(t * clip.duration);
      scene.updateMatrixWorld(true);
      const at = rifle.worldToLocal(scene.getObjectByName(hand)!.getWorldPosition(new Vector3()));
      start ??= at;
      expect(at.distanceTo(start)).toBeLessThan(0.015);
    }
  }
});

test('he falls the way the blow drives him, but not onto a rifle on his back', () => {
  expect(chooseFall({ x: 0, z: -1 }, false)).toBe('back');
  expect(chooseFall({ x: 0, z: -1 }, true)).toBe('side');
  expect(chooseFall({ x: 0.2, z: 1 }, true)).toBe('front');
  expect(chooseFall({ x: 1, z: 0 }, false)).toBe('side');
});
