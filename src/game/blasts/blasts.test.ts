import { existsSync } from 'node:fs';
import { Box3, BoxGeometry, Group, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Breakable } from '@lib/damage/Breakable';
import { Particles } from '@lib/effects/Particles';
import { loadTestGltf } from '../loadTestGltf';
import { BLASTS, type Blast, type BlastName } from './blasts';
import { Explosions } from './Explosions';

const ground = { heightAt: () => 0 };
const names = Object.keys(BLASTS) as BlastName[];

describe('Breakable', () => {
  const block = () => new Mesh(new BoxGeometry(0.4, 0.3, 0.05), new MeshBasicMaterial());
  const play = (thing: Breakable) => {
    for (let i = 0; i < 400; i++) thing.update(1 / 60);
  };

  it('swaps the whole for pieces that end up flat on the ground, inside the walls, and can be mended', () => {
    const pieces = Array.from({ length: 12 }, (_, i) => {
      const piece = block();
      piece.position.set((i % 4) * 0.3, 0.3 + i * 0.1, 0);
      return piece;
    });
    const [intact, broken] = [block(), block()];
    const room = new Box3(new Vector3(3, 0, -7), new Vector3(7, 3, -3));
    const thing = new Breakable({ intact, broken, pieces }, { ground, room });
    thing.position.set(5, 0.5, -5);
    thing.updateMatrixWorld(true);
    expect([intact.visible, broken.visible, pieces[0]!.visible]).toEqual([true, false, false]);
    thing.break(new Vector3(5, 0.6, -4.5), 9);
    expect([intact.visible, broken.visible, pieces[0]!.visible, thing.whole]).toEqual([false, true, true, false]);
    play(thing);
    thing.updateMatrixWorld(true);
    for (const piece of pieces) {
      const box = new Box3().setFromObject(piece);
      expect(box.max.y - box.min.y).toBeLessThan(0.06);
      expect(box.min.y).toBeCloseTo(0, 1);
      expect(room.clone().expandByScalar(0.1).containsPoint(piece.getWorldPosition(new Vector3()))).toBe(true);
    }
    thing.mend();
    expect([thing.whole, pieces[1]!.position.x]).toEqual([true, 0.3]);
  });

  it('works with every breakable model', async () => {
    for (const name of ['cell', 'plank-door', 'factory-window']) {
      const { scene } = await loadTestGltf(name);
      const thing = Breakable.fromModel(scene as Group, { ground });
      expect(thing.children.length, name).toBeGreaterThan(5);
      thing.break(new Vector3(0, 0.5, 1), 8);
      play(thing);
      const box = new Box3().setFromObject(thing.children.at(-1)!);
      expect(box.min.y, name).toBeGreaterThan(-0.12);
    }
  });
});

describe('Explosions', () => {
  it('burn out, and stay within their limits even all at once', () => {
    const explosions = new Explosions(ground);
    const particles = explosions.children.filter((child) => child instanceof Particles);
    const alive = () => particles.reduce((sum, one) => sum + one.alive, 0);
    const opening = { place: new Vector3(0, 1, 2), out: new Vector3(0, 0, 1) };
    for (let i = 0; i < 6; i++) for (const name of names) explosions.explode(BLASTS[name], new Vector3(i, 0.3, 0), [opening]);
    let most = 0;
    for (let i = 0; i < 1600; i++) {
      explosions.update(1 / 60);
      most = Math.max(most, alive());
    }
    expect(most).toBeGreaterThan(300);
    expect(most).toBeLessThanOrEqual(788);
    expect(alive()).toBe(0);
    explosions.dispose();
  });
});

describe('BLASTS', () => {
  it('fits the settings: only what is shut in comes out of openings, and burning fuel lasts longest', () => {
    const last = (name: BlastName) => Math.max(...(BLASTS[name] as Blast).layers.map((layer) => (layer.after ?? 0) + (layer.during ?? 0)));
    expect(names.filter((name) => (BLASTS[name] as Blast).layers.some((layer) => layer.way === 'out'))).toEqual(['charge']);
    expect(last('grenade')).toBeLessThan(1);
    expect(last('fuel')).toBeGreaterThan(5);
  });

  it('have recordings that exist', () => {
    for (const name of names) expect(existsSync(`public/assets/sounds/sfx/${BLASTS[name].sound.file}`), name).toBe(true);
  });
});
