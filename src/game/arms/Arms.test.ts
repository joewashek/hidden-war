import { Mesh, PerspectiveCamera, SkinnedMesh, Vector3, type Object3D } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadTestGltf } from '../loadTestGltf';
import { Arms } from './Arms';
import { WEAPONS, type Sound, type SoundCue } from './weapons';

const CLOTHES = ['sleeves-snowsuit', 'sleeves-battledress', 'gloves-wool'];
const GUNS = ['thompson', 'colt', 'rifle'];
const camera = new PerspectiveCamera();
let arms: Arms;
const pieces = new Map<string, Object3D>();

/** Where the skin really is, after the bones have moved it. */
function points(root: Object3D): Vector3[] {
  arms.updateMatrixWorld(true);
  const found: Vector3[] = [];
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    if (object instanceof SkinnedMesh) object.skeleton.update();
    for (let i = 0; i < object.geometry.attributes.position!.count; i++) {
      found.push(object.localToWorld(object.getVertexPosition(i, new Vector3())));
    }
  });
  return found;
}

const furthest = (from: Vector3[], to: Vector3[]) =>
  Math.max(...from.map((point) => Math.min(...to.map((other) => other.distanceTo(point)))));

beforeAll(async () => {
  const [body, moves, ...rest] = await Promise.all(['arms', 'arms-moves', ...GUNS, ...CLOTHES].map(loadTestGltf));
  [...GUNS, ...CLOTHES].forEach((name, i) => pieces.set(name, rest[i]!.scene));
  arms = new Arms(body!.scene, moves!.animations, pieces);
  arms.hold('thompson');
  arms.update(1, camera);
});

describe('Arms', () => {
  it('moves all clothes with the one skeleton', () => {
    const hands = points(arms.getObjectByName('hands')!);
    expect(furthest(hands, points(pieces.get('gloves-wool')!))).toBeLessThan(0.03);
    const forearms = points(arms.getObjectByName('forearms')!);
    for (const name of CLOTHES.slice(0, 2)) expect(furthest(forearms, points(pieces.get(name)!)), name).toBeLessThan(0.06);
  });

  it('hides only what is covered, and shows it again', () => {
    const bare = (name: string) => arms.getObjectByName(name)!.visible;
    arms.wear('gloves', 'gloves-wool');
    expect([bare('hands'), bare('forearms')]).toEqual([false, true]);
    arms.wear('sleeves', 'sleeves-snowsuit');
    arms.wear('sleeves', 'sleeves-battledress');
    expect(CLOTHES.map((name) => pieces.get(name)!.visible)).toEqual([false, true, true]);
    arms.wear('gloves');
    arms.wear('sleeves');
    expect([bare('hands'), bare('forearms')]).toEqual([true, true]);
  });

  it('keeps both hands on the weapon, in front of the eye', () => {
    const weapon = points(pieces.get('thompson')!);
    for (const name of ['index2_l', 'index2_r', 'middle2_l', 'middle2_r']) {
      const finger = arms.getObjectByName(name)!.getWorldPosition(new Vector3());
      expect(Math.min(...weapon.map((point) => point.distanceTo(finger))), name).toBeLessThan(0.05);
      expect(finger.z, name).toBeLessThan(-0.2);
    }
  });

  it('follows the camera', () => {
    const muzzle = () => points(pieces.get('thompson')!).reduce((sum, p) => sum.add(p), new Vector3()).normalize();
    camera.position.set(0, 0, 0);
    camera.rotation.set(0, Math.PI / 2, 0);
    arms.update(0, camera);
    expect(muzzle().x).toBeLessThan(-0.8);
    camera.rotation.set(0, 0, 0);
  });

  it('says what is missing', () => {
    expect(() => arms.wear('gloves', 'gloves-lost')).toThrow('gloves-lost');
    expect(() => arms.hold('gloves-wool')).toThrow('holding gloves-wool');
  });

  it('never lets go of the gun or the magazine while reloading', () => {
    const wishes = { raised: true, aim: false, trigger: true };
    for (let i = 0; i < 20; i++) arms.update(0.02, camera, wishes);
    expect(arms.handling!.rounds).toBeLessThan(20);
    wishes.trigger = false;
    arms.reload();
    const bone = (name: string) => arms.getObjectByName(name)!;
    const place = (name: string, root = bone(name)) => root.getWorldPosition(new Vector3());
    const gap = (hand: string, thing: string) => {
      arms.updateMatrixWorld(true);
      const local = bone(thing).worldToLocal(place(hand));
      return local;
    };
    arms.update(0.001, camera, wishes);
    const right = gap('hand_r', 'weapon');
    let left: Vector3 | undefined;
    let last: Vector3 | undefined;
    let steps = 0;
    while (arms.handling!.reloading !== undefined && steps++ < 400) {
      const time = arms.handling!.reloading;
      expect(gap('hand_r', 'weapon').distanceTo(right), `right hand at ${time}`).toBeLessThan(0.004);
      if (time > 0.6 && time < 2.15) {
        left ??= gap('hand_l', 'loose');
        expect(gap('hand_l', 'loose').distanceTo(left), `left hand at ${time}`).toBeLessThan(0.004);
      }
      // No jumps: nothing moves faster than 4 metres per second
      const now = place('hand_l');
      if (last) expect(now.distanceTo(last), `jump at ${time}`).toBeLessThan(0.04);
      last = now;
      arms.update(0.01, camera, wishes);
    }
    expect(steps).toBeGreaterThan(200);
    expect(arms.handling!.rounds).toBe(20);
  });

  it('starts each sound of the reload once, on time', () => {
    const heard: number[] = [];
    let time = 0;
    arms.onSound = (sound) => {
      const cue = sound as SoundCue;
      if (cue.at === undefined) return; // a shot
      heard.push(cue.at);
      expect(time - cue.at).toBeGreaterThanOrEqual(-0.06);
      expect(time - cue.at).toBeLessThan(0.06);
    };
    arms.hold('thompson');
    arms.update(1, camera);
    for (let i = 0; i < 20; i++) arms.update(0.02, camera, { raised: true, aim: false, trigger: true });
    arms.reload();
    arms.update(0.001, camera);
    for (; time < 3.5; time += 0.05) arms.update(0.05, camera);
    expect(heard).toEqual(WEAPONS.thompson!.reloadSounds.map((cue) => cue.at));
    arms.onSound = undefined;
  });

  it.each([['thompson', [0, 0.116, 0.444]], ['colt', [0, 0.0828, 0.1605]], ['rifle', [0, 0.0745, 0.785]]] as const)('puts the front sight of the %s in the middle of the view', (name, sight) => {
    arms.hold(name);
    for (let i = 0; i < 60; i++) arms.update(0.02, camera, { raised: true, aim: true, trigger: false });
    arms.updateMatrixWorld(true);
    const weapon = arms.getObjectByName('weapon')!;
    const model = pieces.get(name)!;
    const tip = model.localToWorld(new Vector3(...sight));
    expect(weapon).toBeDefined();
    expect(Math.abs(tip.x / tip.z)).toBeLessThan(0.005);
    expect(Math.abs(tip.y / tip.z)).toBeLessThan(0.005);
  });

  it('keeps hold of the pistol and its new magazine while reloading', () => {
    arms.hold('colt');
    arms.update(1, camera);
    arms.update(0.1, camera, { raised: true, aim: false, trigger: true });
    arms.reload();
    arms.update(0.001, camera);
    const inside = (hand: string, thing: string) => {
      arms.updateMatrixWorld(true);
      return arms.getObjectByName(thing)!.worldToLocal(arms.getObjectByName(hand)!.getWorldPosition(new Vector3()));
    };
    const right = inside('hand_r', 'weapon');
    let left: Vector3 | undefined;
    for (let i = 0; i < 230 && arms.handling!.reloading !== undefined; i++) {
      const time = arms.handling!.reloading;
      expect(inside('hand_r', 'weapon').distanceTo(right), `right hand at ${time}`).toBeLessThan(0.005);
      if (time > 1 && time < 1.6) { // from when they come into view
        left ??= inside('hand_l', 'loose');
        expect(inside('hand_l', 'loose').distanceTo(left), `left hand at ${time}`).toBeLessThan(0.005);
      }
      arms.update(0.01, camera);
    }
  });

  it('lowers one weapon before taking the other, and each keeps its rounds', () => {
    arms.hold('colt');
    arms.update(1, camera);
    for (let i = 0; i < 20; i++) arms.update(0.02, camera, { raised: true, aim: false, trigger: true });
    const { rounds } = arms.handling!;
    expect(rounds).toBeLessThan(7);
    arms.take('thompson');
    arms.update(0.1, camera);
    expect(pieces.get('colt')!.visible).toBe(true);
    for (let i = 0; i < 60; i++) arms.update(0.02, camera);
    expect([pieces.get('colt')!.visible, pieces.get('thompson')!.visible, arms.handling!.raised]).toEqual([false, true, 1]);
    arms.take('colt');
    for (let i = 0; i < 60; i++) arms.update(0.02, camera);
    expect(arms.handling!.rounds).toBe(rounds);
  });

  it('sounds every shot of the Colt, and the slide only when it was empty', () => {
    const heard: Sound[] = [];
    arms.onSound = (sound) => heard.push(sound);
    const { shotSound, emptySound, reloadSounds } = WEAPONS.colt!;
    const wait = (seconds: number, trigger = false) => {
      for (let t = 0; t < seconds; t += 0.02) arms.update(0.02, camera, { raised: true, aim: false, trigger });
    };
    arms.hold('colt');
    arms.reload();
    wait(4);
    heard.length = 0;
    wait(0.3, true);
    expect(heard).toEqual([shotSound]);
    arms.reload();
    wait(3);
    expect(heard).toEqual([shotSound, ...reloadSounds.filter((cue) => !cue.whenEmpty)]);
    heard.length = 0;
    for (let i = 0; i < 8; i++) {
      wait(0.1, true);
      wait(0.3);
    }
    arms.reload();
    wait(3);
    expect(heard).toEqual([...Array(7).fill(shotSound), emptySound, ...reloadSounds]);
    arms.onSound = undefined;
  });

  it('keeps hold of the rifle, its bolt and its cartridges', () => {
    const inside = (hand: string, thing: string) => {
      arms.updateMatrixWorld(true);
      return arms.getObjectByName(thing)!.worldToLocal(arms.getObjectByName(hand)!.getWorldPosition(new Vector3()));
    };
    const steady = (hand: string, thing: string, from: number, to: number, time: () => number | undefined) => {
      let first: Vector3 | undefined;
      let checks = 0;
      for (let i = 0; i < 400 && time() !== undefined; i++) {
        if (time()! > from && time()! < to) {
          first ??= inside(hand, thing);
          expect(inside(hand, thing).distanceTo(first), `${hand} on ${thing} at ${time()}`).toBeLessThan(0.006);
          checks++;
        }
        arms.update(0.01, camera);
      }
      expect(checks).toBeGreaterThan(10);
    };
    arms.hold('rifle');
    arms.update(1, camera);
    for (let i = 0; i < 15; i++) arms.update(0.02, camera, { raised: true, aim: false, trigger: true });
    while (arms.handling!.cycling === undefined) arms.update(0.01, camera);
    // Sliding only: while the bolt turns, the hand turns less.
    steady('hand_r', 'bolt', 0.35, 0.73, () => arms.handling!.cycling);
    arms.reload();
    arms.update(0.001, camera);
    expect(pieces.get('rifle')!.visible).toBe(true);
    expect(arms.getObjectByName('cartridges')!.visible).toBe(true);
    steady('hand_r', 'load', 1.2, 2.08, () => arms.handling!.reloading);
    expect(arms.getObjectByName('cartridges')!.visible).toBe(false);
  });
});
