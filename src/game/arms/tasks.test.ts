import { existsSync } from 'node:fs';
import { Group, PerspectiveCamera, Scene, Vector3, type Object3D } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { disposeObject } from '@lib/disposeObject';
import { loadTestGltf } from '../loadTestGltf';
import { Arms } from './Arms';
import { lungeAt, TASKS, TOOLS, type Task, type TaskName } from './tasks';

const camera = new PerspectiveCamera();
const names = Object.keys(TASKS) as TaskName[];
const bareHanded = names.filter((name) => (TASKS[name] as Task).with === undefined);
const pieces = new Map<string, Object3D>();
let arms: Arms;

const lookDown = (task: Task) => {
  camera.rotation.set(-task.lookDown, 0, 0);
  camera.updateMatrixWorld();
};
/** Runs until the task is over, and tells what happened. */
function perform(name: TaskName, each: () => void = () => {}): string[] {
  const events: string[] = [];
  arms.onTask = (event) => events.push(event);
  lookDown(TASKS[name]);
  arms.hold((TASKS[name] as Task).with ?? 'colt');
  for (let i = 0; i < 100; i++) arms.update(0.02, camera);
  arms.perform(name);
  for (let i = 0; i < 600 && arms.task; i++) {
    arms.update(0.02, camera);
    each();
  }
  arms.onTask = undefined;
  return events;
}

beforeAll(async () => {
  const things = ['colt', 'knife', ...Object.keys(TOOLS)];
  const [body, moves, ...rest] = await Promise.all(['arms', 'arms-moves', ...things].map(loadTestGltf));
  things.forEach((name, i) => pieces.set(name, rest[i]!.scene));
  arms = new Arms(body!.scene, moves!.animations, pieces);
  arms.hold('colt');
  arms.update(1, camera);
});

describe('tasks', () => {
  it.each(bareHanded)('%s puts the gun away, does the work, and takes the gun up again', (name) => {
    const task: Task = TASKS[name];
    for (let i = 0; i < 100; i++) arms.update(0.02, camera);
    expect(arms.handling!.raised).toBe(1);
    let together = false;
    const events = perform(name, () => {
      if (pieces.get('colt')!.visible && task.tool && pieces.get(task.tool)!.visible) together = true;
    });
    expect(events).toEqual(task.events.map((event) => event.name));
    expect(together).toBe(false);
    for (const tool of Object.keys(TOOLS)) expect(pieces.get(tool)!.visible, tool).toBe(false);
    for (let i = 0; i < 100; i++) arms.update(0.02, camera);
    expect([arms.handling!.raised, pieces.get('colt')!.visible, arms.handling!.rounds]).toEqual([1, true, 7]);
  });

  it('silence is done with the knife, straight from holding it and back again without a jump', () => {
    arms.hold('colt');
    for (let i = 0; i < 100; i++) arms.update(0.02, camera);
    arms.perform('silence');
    expect(arms.task).toBeUndefined();
    let last: Vector3 | undefined;
    const events = perform('silence', () => {
      expect(pieces.get('knife')!.visible).toBe(true);
      arms.updateMatrixWorld(true);
      const hand = arms.getObjectByName('hand_r')!.getWorldPosition(new Vector3());
      if (last) expect(hand.distanceTo(last)).toBeLessThan(0.07); // 3.5 metres per second
      last = hand;
    });
    expect(events).toEqual(TASKS.silence.events.map((event) => event.name));
    expect(arms.ready).toBe('knife');
    arms.update(0.02, camera, { raised: true, aim: true, trigger: true });
    expect([arms.handling!.aimed, arms.handling!.rounds, arms.ready]).toEqual([0, 0, 'knife']);
  });

  it.each(names)('%s is heard, at the moments its hands do something', (name) => {
    const sounds = (TASKS[name] as Task).sounds!;
    const heard: string[] = [];
    arms.onSound = ({ file }) => heard.push(file);
    perform(name);
    arms.onSound = undefined;
    expect(heard).toEqual(sounds.map(({ file }) => file));
    for (const file of heard) expect(existsSync(`public/assets/sounds/sfx/${file}`), file).toBe(true);
  });

  // Which point of which part does the work, and when
  it.each([
    ['cut', 'cut', 'cutters', [0, 0, 0.475]],
    ['placeCharge', 'placed', 'charge', [0, 0.018, 0]],
    ['lightFuse', 'lit', 'match', [0, 0, 0.047]],
  ] as const)('%s brings the tool to its target', (name, event, part, point) => {
    const { target } = TASKS[name];
    lookDown(TASKS[name]);
    let reached: Vector3 | undefined;
    arms.onTask = (happened) => {
      if (happened === event) reached = arms.getObjectByName(part)!.localToWorld(new Vector3(...point));
    };
    arms.perform(name);
    for (let i = 0; i < 600 && arms.task; i++) arms.update(0.02, camera);
    arms.onTask = undefined;
    expect(reached!.distanceTo(new Vector3(0, -target.below, -target.ahead)), JSON.stringify(reached)).toBeLessThan(0.03);
  });

  it('takes the gun chosen meanwhile, and does one task at a time', () => {
    arms.perform('shove');
    arms.update(0.02, camera);
    for (let i = 0; i < 40; i++) arms.update(0.02, camera);
    arms.perform('cut');
    expect(arms.task).toBe('shove');
    for (let i = 0; i < 300 && arms.task; i++) arms.update(0.02, camera);
    expect(arms.task).toBeUndefined();
  });

  it('can be cleaned up with the scene they are in', () => {
    const scene = new Scene();
    const pair = new Arms(new Group(), [], new Map());
    scene.add(pair);
    expect(() => disposeObject(scene)).not.toThrow();
    expect(pair.parent).toBeNull();
  });

  it('throws the player at the door and back', () => {
    const { lunges } = TASKS.shove;
    expect(lungeAt(TASKS.shove, 0)).toBe(0);
    for (const { at, forward } of lunges) expect(lungeAt(TASKS.shove, at)).toBeCloseTo(forward, 2);
    expect(lungeAt(TASKS.shove, 0.55)).toBeLessThan(0);
    expect(lungeAt(TASKS.shove, 2.1)).toBe(0);
    expect(lungeAt(TASKS.cut, 1)).toBe(0);
  });
});
