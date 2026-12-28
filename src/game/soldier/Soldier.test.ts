import { SkinnedMesh, Vector3, type Object3D } from 'three';
import { beforeAll, expect, test, vi } from 'vitest';
import { loadTestModel } from './loadTestModel';
import type { SoldierAction, SoldierModel } from './Soldier';
import type { SoldierLook } from './SoldierLook';

let model: SoldierModel;
beforeAll(async () => {
  model = await loadTestModel();
});

function after(seconds: number, action: Partial<SoldierAction>, look?: Partial<SoldierLook>) {
  const man = model.create(look);
  for (let t = 0; t < seconds; t += 1 / 30) man.update(1 / 30, action);
  man.updateMatrixWorld(true);
  const at = (name: string) => man.getObjectByName(name)!.getWorldPosition(new Vector3());
  return { man, at };
}

test('a heavy man keeps his arms down, a little wider than others', () => {
  // Both at the same moment of standing about: each shifts his weight from foot to foot.
  const chance = vi.spyOn(Math, 'random').mockReturnValue(Math.random());
  const heavy = after(5, {}, { build: 'heavy' }).at('hand_l');
  const normal = after(5, {}).at('hand_l');
  chance.mockRestore();
  expect(heavy.x - normal.x).toBeGreaterThan(0.03);
  expect(heavy.x - normal.x).toBeLessThan(0.12);
});

test('turning his head does not add up over time', () => {
  // Both at the same moment of standing about, as he also looks around by himself.
  const chance = vi.spyOn(Math, 'random').mockReturnValue(Math.random());
  const { man } = after(5, { headYaw: 0.8 });
  const forward = man.head.getWorldDirection(new Vector3());
  const straight = after(5, {}).man.head.getWorldDirection(new Vector3());
  chance.mockRestore();
  expect(forward.angleTo(straight)).toBeLessThan(0.95);
});

test('he aims straight ahead and level', () => {
  const { man } = after(4, { rifle: 'aim' });
  const muzzle = man.getObjectByName('guard-rifle')!.getWorldDirection(new Vector3());
  expect(muzzle.angleTo(new Vector3(0, 0, 1))).toBeLessThan(0.05);
});

test('he can only fire while aiming, and not again until he has worked the bolt', () => {
  expect(after(2, {}).man.fire()).toBe(false);
  const { man } = after(4, { rifle: 'aim' });
  expect(man.fire()).toBe(true);
  man.update(1 / 30, { rifle: 'aim' });
  expect(man.fire()).toBe(false);
  for (let t = 0; t < 2; t += 1 / 30) man.update(1 / 30, { rifle: 'aim' });
  expect(man.fire()).toBe(true);
});

test.each(['back', 'front', 'side'] as const)('he ends up lying on the ground, not in it: %s', (way) => {
  const { man } = after(4, { rifle: 'ready' });
  man.fall(new Vector3(0, 0, -1), way);
  let last = new Vector3();
  let moved = 0;
  for (let t = 0; t < 4; t += 1 / 30) {
    man.update(1 / 30);
    man.updateMatrixWorld(true);
    const head = man.head.getWorldPosition(new Vector3());
    moved = head.distanceTo(last);
    last = head;
  }
  expect(moved).toBeLessThan(0.001);
  for (const name of ['hips', 'chest', 'head', 'hand_l', 'hand_r', 'foot_l', 'foot_r', 'shin_l', 'shin_r']) {
    const { y } = man.getObjectByName(name)!.getWorldPosition(new Vector3());
    expect(y, name).toBeGreaterThan(0.01);
    expect(y, name).toBeLessThan(0.5);
  }
  expect(man.getObjectByName('guard-rifle')!.getWorldPosition(new Vector3()).y).toBeCloseTo(0.03);
});

/** The lowest point of his surface around each bone, in metres. */
function lowest(man: Object3D): Map<string, number> {
  const lows = new Map<string, number>();
  const spot = new Vector3();
  man.updateMatrixWorld(true);
  man.traverse((mesh) => {
    if (!(mesh instanceof SkinnedMesh) || !mesh.visible) return;
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
    for (let i = 0; i < position!.count; i++) {
      const main = [0, 1, 2, 3].reduce((best, k) => (skinWeight!.getComponent(i, k) > skinWeight!.getComponent(i, best) ? k : best));
      const bone = mesh.skeleton.bones[skinIndex!.getComponent(i, main)]!.name;
      const { y } = mesh.localToWorld(mesh.getVertexPosition(i, spot));
      lows.set(bone, Math.min(lows.get(bone) ?? Infinity, y));
    }
  });
  return lows;
}

test.each([
  ['back', ['hips', 'chest', 'head', 'hand_l', 'hand_r', 'foot_l', 'foot_r']],
  ['front', ['hips', 'chest', 'head', 'hand_l', 'hand_r', 'shin_l', 'shin_r', 'foot_l', 'foot_r']],
  ['side', ['hips', 'chest', 'head', 'upperarm_l', 'hand_l', 'thigh_l', 'shin_l', 'foot_l', 'foot_r']],
] as const)('nothing that should lie on the ground floats above it: %s', (way, resting) => {
  for (const build of ['thin', 'normal', 'heavy'] as const) {
    const { man } = after(1, {}, { build });
    man.fall(new Vector3(0, 0, -1), way);
    for (let t = 0; t < 4; t += 1 / 30) man.update(1 / 30);
    const lows = lowest(man);
    for (const bone of resting) expect(lows.get(bone), `${build}: ${bone}`).toBeLessThan(0.04);
    // Only soft things may sink in
    expect(lows.get('head'), build).toBeGreaterThan(-0.03);
    for (const hand of ['hand_l', 'hand_r']) expect(lows.get(hand), `${build}: ${hand}`).toBeGreaterThan(-0.03);
  }
});

test('he flinches when hit and then stands as before', () => {
  // Compared with a man who moves the same but isn't hit, because he also sways by himself.
  const chance = vi.spyOn(Math, 'random').mockReturnValue(Math.random());
  const hit = after(5, {});
  const calm = after(5, {});
  chance.mockRestore();
  const pushed = () => hit.at('head').sub(calm.at('head'));
  hit.man.hit(new Vector3(0, 0, -1));
  let furthest = 0;
  for (let t = 0; t < 2; t += 1 / 30) {
    for (const { man } of [hit, calm]) {
      man.update(1 / 30);
      man.updateMatrixWorld(true);
    }
    furthest = Math.min(furthest, pushed().z);
  }
  expect(furthest).toBeLessThan(-0.04);
  expect(pushed().length()).toBeLessThan(0.005);
});

test('after a reset he stands with the rifle on his back again', () => {
  const { man, at } = after(4, { rifle: 'aim' });
  man.fall(new Vector3(0, 0, -1));
  for (let t = 0; t < 3; t += 1 / 30) man.update(1 / 30);
  man.reset();
  for (let t = 0; t < 1; t += 1 / 30) man.update(1 / 30);
  man.updateMatrixWorld(true);
  expect(at('head').y).toBeGreaterThan(1.4);
  expect(at('guard-rifle').z).toBeLessThan(-0.1);
});

const hill = (degrees: number, turned: number) => {
  const rise = Math.tan((degrees * Math.PI) / 180);
  return { heightAt: (x: number, z: number) => rise * (z * Math.cos(turned) + x * Math.sin(turned)) };
};

test.each([['uphill', 0], ['downhill', Math.PI], ['across', Math.PI / 2]] as const)('his feet follow a slope: %s', (_, turned) => {
  const ground = hill(20, turned);
  for (const speed of [0, 1.25]) {
    const man = model.create();
    man.ground = ground;
    for (let t = 0; t < 4; t += 1 / 60) {
      man.position.z += speed / 60;
      man.position.y = ground.heightAt(0, man.position.z);
      man.update(1 / 60, { speed });
      if (t < 1) continue;
      man.updateMatrixWorld(true);
      const gaps = ['toe_l', 'toe_r'].map((name) => {
        const toe = man.getObjectByName(name)!.getWorldPosition(new Vector3());
        return toe.y - ground.heightAt(toe.x, toe.z);
      });
      // The joint of the toes is 3 cm above the sole. One foot always carries him.
      expect(Math.min(...gaps)).toBeGreaterThan(0);
      expect(Math.min(...gaps)).toBeLessThan(0.065);
    }
  }
});

test.each(['back', 'front', 'side'] as const)('he lies along a slope, and so does his rifle: %s', (way) => {
  for (const turned of [0, Math.PI, Math.PI / 2]) {
    const ground = hill(25, turned);
    const man = model.create();
    man.ground = ground;
    for (let t = 0; t < 3; t += 1 / 30) man.update(1 / 30, { rifle: 'ready' });
    man.fall(new Vector3(0, 0, -1), way);
    for (let t = 0; t < 4; t += 1 / 30) man.update(1 / 30);
    man.updateMatrixWorld(true);
    for (const name of ['hips', 'chest', 'head', 'hand_l', 'hand_r', 'foot_l', 'foot_r', 'guard-rifle']) {
      const spot = man.getObjectByName(name)!.getWorldPosition(new Vector3());
      const gap = spot.y - ground.heightAt(spot.x, spot.z);
      expect(gap, name).toBeGreaterThan(0.005);
      expect(gap, name).toBeLessThan(0.5);
    }
    // Both ends of the rifle, seen from its grip
    const rifle = man.getObjectByName('guard-rifle')!;
    for (const end of [-0.28, 0.78]) {
      const spot = rifle.localToWorld(new Vector3(0, 0, end));
      const gap = spot.y - ground.heightAt(spot.x, spot.z);
      expect(gap, `rifle at ${end}, slope turned ${turned}`).toBeGreaterThan(0);
      expect(gap, `rifle at ${end}, slope turned ${turned}`).toBeLessThan(0.06);
    }
  }
});

test('nothing jumps when he changes from one thing to another', () => {
  const man = model.create();
  const names = ['head', 'hand_l', 'hand_r', 'foot_l', 'foot_r', 'guard-rifle'];
  const places = () => {
    man.updateMatrixWorld(true);
    return names.map((name) => man.getObjectByName(name)!.getWorldPosition(new Vector3()));
  };
  const steps: [string, Partial<SoldierAction>, (() => unknown)?][] = [
    ['calm', {}], ['walk', { speed: 1.1 }], ['suspicious', { mood: 'suspicious' }], ['investigate', { speed: 1.5, mood: 'suspicious' }],
    ['alert', { mood: 'alert' }], ['chase', { speed: 3.4, mood: 'alert' }], ['draw', { mood: 'alert', rifle: 'aim' }],
    ['fire', { rifle: 'aim' }, () => man.fire()], ['reload', { rifle: 'ready' }, () => man.reload()],
    ['run with it', { speed: 3.4, rifle: 'ready' }], ['search', { mood: 'searching', rifle: 'ready' }], ['put away', {}],
    ['draw, then change his mind', { rifle: 'ready' }], ['back', {}], ['hit', {}, () => man.hit(new Vector3(0, 0, -1))],
    ['fall', {}, () => man.fall(new Vector3(0, 0, 1))],
  ];
  man.update(1 / 60);
  let last = places();
  const fastest: Record<string, number> = {};
  for (const [step, action, act] of steps) {
    act?.();
    const seconds = step.startsWith('draw,') ? 0.6 : 2.5;
    for (let t = 0; t < seconds; t += 1 / 60) {
      man.update(1 / 60, action);
      const now = places();
      now.forEach((place, i) => {
        const speed = place.distanceTo(last[i]!) * 60;
        if (speed > (fastest[step] ?? 0)) fastest[step] = speed;
      });
      last = now;
    }
  }
  // A quick swing of an arm is about 5 metres per second. A jump would be far more.
  for (const [step, speed] of Object.entries(fastest)) expect(speed, step).toBeLessThan(8);
});
