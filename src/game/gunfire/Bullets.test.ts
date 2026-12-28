import { BoxGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Vector3, type Object3D } from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { PlayerPresence } from '@lib/stealth/PlayerPresence';
import type { Guard } from '../Guard';
import { WEAPONS } from '../arms/weapons';
import { Bullets, type BulletsOptions } from './Bullets';
import { Gunfire } from './Gunfire';
import type { HitSounds } from './HitSounds';
import type { Surface } from './surfaces';

const AHEAD = new Vector3(0, 0, -1);
const ground = { heightAt: () => 0 };
const material = new MeshBasicMaterial();

function man(z: number): Guard {
  const guard = { down: false, space: { minX: -0.18, maxX: 0.18, minZ: z - 0.18, maxZ: z + 0.18 }, soldier: { position: new Vector3(0, 0, z) }, shot: () => { guard.down = true; } };
  return guard as unknown as Guard;
}

function setUp(options: Partial<BulletsOptions> = {}) {
  const gunfire = new Gunfire({ ground });
  const hit = vi.spyOn(gunfire, 'hit');
  const bullets = new Bullets({ gunfire, solid: new Map(), ground, ...options });
  const fire = (direction = AHEAD, by?: Guard) => bullets.fire({ from: new Vector3(0, 1.4, 0), direction, muzzle: new Vector3(0, 1.3, -0.5), weapon: WEAPONS.rifle! }, by);
  return { fire, hit };
}

const wall = (z: number) => {
  const mesh = new Mesh(new BoxGeometry(4, 3, 0.2), material);
  mesh.position.set(0, 1.5, z);
  mesh.updateMatrixWorld();
  return mesh;
};

describe('Bullets', () => {
  it('fell a man, but only the first in their way, and not one behind a wall', () => {
    const men = [man(-12), man(-8)];
    const { fire } = setUp({ men });
    expect(fire()?.man).toBe(men[1]);
    expect(men.map((one) => one.down)).toEqual([false, true]);
    expect(fire()?.distance).toBeCloseTo(11.77, 2); // over the one who lies there

    const hidden = setUp({ men: [man(-8)], solid: new Map<Object3D, Surface>([[wall(-5), 'concrete']]) });
    expect(hidden.fire()).toMatchObject({ what: 'concrete' });
  });

  it('from a guard hit the player and not his comrades, unless there is cover or the player ducks', () => {
    const player = { position: new Vector3(0, 0, -10), body: [new Vector3(0, 0.3, -10), new Vector3(0, 1.65, -10)] } as PlayerPresence;
    const [shooter, comrade] = [man(4), man(-5)];
    const { fire } = setUp({ men: [shooter, comrade], player });
    expect(fire(AHEAD, shooter)).toMatchObject({ player: true, distance: expect.closeTo(9.77, 2) });
    expect(comrade.down).toBe(false);
    expect(fire()?.man).toBe(comrade); // the player's own bullets do hit men, and never the player

    const solid = new Map<Object3D, Surface>([[wall(-7), 'concrete']]);
    expect(setUp({ player, solid }).fire(AHEAD, shooter)).toMatchObject({ what: 'concrete' });
    const low = { position: player.position, body: [new Vector3(0, 0.6, -10), new Vector3(0, 1, -10)] } as PlayerPresence;
    expect(setUp({ player: low }).fire(AHEAD, shooter)).toBeUndefined();
  });

  it('are heard where they strike, whatever that is', () => {
    const play = vi.fn();
    const sounds = { play } as unknown as HitSounds;
    const [guard, door] = [man(-8), new Map<Object3D, Surface>([[wall(-20), 'metal']])];
    const { fire } = setUp({ men: [guard], solid: door, sounds });
    fire();
    fire();
    fire(new Vector3(0, 1, 0)); // into the sky
    expect(play.mock.calls.map(([what]) => what)).toEqual(['man', 'metal']);
    expect(play.mock.calls[0]![2]).toBeCloseTo(7.77, 2);
  });

  it('mark copies that are drawn together, facing out of them', () => {
    const crates = new InstancedMesh(new BoxGeometry(1, 3, 1), material, 2);
    crates.setMatrixAt(0, new Matrix4().makeTranslation(9, 0, -5));
    crates.setMatrixAt(1, new Matrix4().makeRotationY(Math.PI / 2).setPosition(0, 1, -5));
    crates.computeBoundingSphere();
    const { fire, hit } = setUp({ solid: new Map<Object3D, Surface>([[crates, 'wood']]) });
    expect(fire()?.distance).toBeCloseTo(4.5);
    expect(hit.mock.calls[0]![2].distanceTo(new Vector3(0, 0, 1))).toBeLessThan(1e-6);
  });

  it('stop in trunks and in the snow, but not in bushes', () => {
    const trunk = { x: 0, z: -6, radius: 0.2, bottom: 0, top: 9 };
    expect(setUp({ trunks: [trunk] }).fire()).toMatchObject({ what: 'wood', distance: expect.closeTo(5.8, 5) });
    expect(setUp({ trunks: [{ ...trunk, slowsTo: 0.5 }] }).fire()).toBeUndefined();
    const down = setUp().fire(new Vector3(0, -1, -1).normalize())!;
    expect(down.what).toBe('snow');
    expect(down.point.y).toBeCloseTo(0, 5);
  });
});
