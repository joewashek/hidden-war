import { Color, DirectionalLight, Fog, HemisphereLight, Mesh, Vector3, type Object3D } from 'three';
import { AmbientLoop } from '@lib/audio/AmbientLoop';
import { SoundPlayer } from '@lib/audio/SoundPlayer';
import { CloudySky } from '@lib/effects/CloudySky';
import { plantObstacles } from '@lib/nature/plantObstacles';
import { plantSurfaces } from '@lib/nature/plantSurfaces';
import { Planting, type Spot } from '@lib/nature/Planting';
import { disposePlants, loadPlants } from '@lib/nature/plantModels';
import { scatter } from '@lib/nature/scatter';
import { block } from '@lib/models/block';
import { Props, type PropSpot } from '@lib/models/Props';
import { boxObstacles } from '@lib/player/boxObstacles';
import { FirstPersonController } from '@lib/player/FirstPersonController';
import { RoundObstacles } from '@lib/player/roundObstacles';
import { steadySun } from '@lib/render/steadySun';
import { sightBlocker, type SightBlocker } from '@lib/stealth/lineOfSight';
import { PlayerPresence } from '@lib/stealth/PlayerPresence';
import { DEFAULT_SENTRY_SETTINGS } from '@lib/stealth/Sentry';
import { ChunkedTerrain } from '@lib/terrain/ChunkedTerrain';
import { HeightField } from '@lib/terrain/HeightField';
import { tileFbm } from '@lib/textures/proceduralTexture';
import { HurtFlash } from '@lib/ui/HurtFlash';
import { defineScene } from '@playground/defineScene';
import { WalkMode } from '@playground/WalkMode';
import { Arms } from '../game/arms/Arms';
import { loadWeaponSounds } from '../game/arms/loadWeaponSounds';
import { Guard, type GuardOptions } from '../game/Guard';
import { Bullets, type BulletHit } from '../game/gunfire/Bullets';
import { Gunfire } from '../game/gunfire/Gunfire';
import { HitSounds } from '../game/gunfire/HitSounds';
import { ReturnFire } from '../game/gunfire/ReturnFire';
import type { Surface } from '../game/gunfire/surfaces';
import { blocksView, BUSH_SPEED, plantRule } from '../game/nature/plantRules';
import { Finishes } from '../game/places/textures';
import { PlayerSteps } from '../game/player/steps';
import { SoldierModel } from '../game/soldier/Soldier';
import { NATURE_FILES } from './nature';
import { WEAPON_HELP, weaponControls } from './viewer/weaponControls';

// Every weapon against men and things at real distances, in daylight. The men get up again, and notice nothing
// unless they are set to shoot back; the player can't die here.
// The player stands at the middle and shoots along -z. The place is made up.
const GUNS = ['thompson', 'colt', 'rifle'];
const SKY = 0xa9b6c4;
const HALF = 100; // metres
const LYING = 4; // seconds
const SHOT_HEARD = 90; // metres
const SHADOWS = 38;
const SPAWN = { x: 0, z: 1 };
const WALL = { x: -4.6, z: -12, width: 3, height: 2.2, depth: 0.4 };
/** Where the men are. Those with a second x walk between the two. */
const MEN = [{ x: 1.6, z: -10 }, { x: -1.8, to: 3.5, z: -20 }, { x: 5, z: -30 }, { x: -7, to: 6, z: -45 }, { x: 0.5, z: -70 }] as const;

function ground(): HeightField {
  const size = HALF * 2 + 1;
  const samples = new Float32Array(size * size);
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const [x, z] = [col - HALF, row - HALF];
      const away = Math.max(Math.abs(x) - 13, -78 - z, z - 6, 0); // banks around the lane
      samples[row * size + col] = (tileFbm(col / size, row / size, 14, 3, 8) - 0.45) * 0.5 + Math.min(away * 0.32, 4.5);
    }
  }
  return new HeightField({ samples, size, spacing: 1 });
}

export default defineScene({
  title: 'Firing range',
  async setup(ctx) {
    const { scene, camera, controls, renderer, gui } = ctx;
    scene.background = new Color(SKY);
    scene.fog = new Fog(SKY, 60, 420);
    const snow = { value: 0.85 };
    const sounds = new SoundPlayer(camera);
    const [finishes, models, soldiers, arms, playGun, hits, steps, howl] = await Promise.all([
      Finishes.load(snow), loadPlants(NATURE_FILES), SoldierModel.load(), Arms.load({ sleeves: ['sleeves-snowsuit'], gloves: ['gloves-wool'], held: GUNS }),
      loadWeaponSounds(sounds, GUNS), HitSounds.load(sounds), PlayerSteps.load(sounds),
      sounds.load('assets/sounds/sfx/wind.ogg').then((recording) => new AmbientLoop(sounds, recording, { trimStart: 2, trimEnd: 2.5, blend: 4 })),
    ]);
    const props = await Props.load(['crate', 'drum'].map((name) => `assets/models/${name}.glb`), { detail: finishes.pictures.detail, snow });

    const field = ground();
    const terrain = new ChunkedTerrain(field, { material: finishes.of('snow', { bare: true, patches: 0.16, size: 4 }), chunkCells: 40, levels: [{ stride: 1, distance: 70 }, { stride: 2, distance: Infinity }] });
    terrain.children.forEach((chunk) => (chunk.receiveShadow = true));
    const ambient = new HemisphereLight(0xdfe9ff, 0x9aa2ac, 1.5);
    const sun = new DirectionalLight(0xfff1dc, 2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -SHADOWS, right: SHADOWS, top: SHADOWS, bottom: -SHADOWS, near: 1, far: 200 });
    sun.shadow.normalBias = 0.04;
    const sunFrom = new Vector3(0.6, 0.6, 0.55).normalize().multiplyScalar(100);
    const sky = new CloudySky();
    sky.setColors({ horizon: new Color(SKY), dark: new Color(0x8492a2), light: new Color(0xbcc7d2) });

    // Trees on the banks
    const spots: Spot[] = [];
    scatter({ minX: -60, maxX: 60, minZ: -99, maxZ: 40 }, 5.4, 21, (x, z, random) => {
      if (Math.abs(x) < 17 && z > -84 && z < 12) return;
      const kind = random();
      if (random() < 0.35) return;
      const name = kind < 0.15 ? 'birch-1' : kind < 0.4 ? 'pine-2' : kind < 0.7 ? 'spruce-1' : 'spruce-3';
      spots.push({ name, x, z, y: field.heightAt(x, z) - 0.05, turn: random() * 7, size: 0.8 + random() * 0.4 });
    });
    const planting = new Planting({ models, renderer, snow: { value: 0.55 }, pictureFrom: 40 }, spots);

    // Things to shoot at
    const solid = new Map<Object3D, Surface>();
    const on = (x: number, z: number, up = 0, turn = 0): PropSpot => ({ x, y: field.heightAt(x, z) + up, z, turn });
    const crates = [on(-1.9, -7.5, 0, 0.3), on(-1.1, -7.7, 0, 0.1), on(-1.5, -7.6, 0.54, 0.5), on(4.4, -26, 0, 0.2), on(5.3, -26.1, 0, -0.1)];
    const drums = [on(3.4, -8), on(4.05, -8.3), on(3.8, -14), on(-3, -34), on(-3.6, -34.4)];
    for (const [kind, group] of [['wood', props.many('crate', crates)], ['metal', props.many('drum', drums)]] as const) {
      for (const mesh of group.children) solid.set(mesh, kind);
      scene.add(group);
    }
    const { x, z, width, height, depth } = WALL;
    const wall = new Mesh(block([x - width / 2, x + width / 2], [-0.4, height], [z - depth / 2, z + depth / 2]), finishes.of('concrete-boards'));
    wall.castShadow = wall.receiveShadow = true;
    solid.set(wall, 'concrete');
    scene.add(wall, terrain, planting, ambient, sun, sun.target, sky, arms);

    // The men
    let blocksSight: SightBlocker = () => false;
    const senses = { ...DEFAULT_SENTRY_SETTINGS, litRange: 90 };
    const shared: Omit<GuardOptions, 'post'> = { ground: field, senses, blocksSight: (from, to) => blocksSight(from, to), findPath: (_from, to) => [to] };
    const men = MEN.map((spot, i) => new Guard(soldiers, {
      ...shared, post: { x: spot.x, z: spot.z, yaw: i % 2 ? 1.2 : 0.1 }, look: i % 2 ? { height: 'taller', build: 'heavy' } : {},
      patrol: 'to' in spot ? [{ x: spot.x, z: spot.z, yaw: 1.2, wait: 1.5 }, { x: spot.to, z: spot.z, yaw: -1.2, wait: 1.5 }] : undefined,
    }));
    const lain = men.map(() => 0);
    scene.add(...men);

    // Weapons
    const gunfire = new Gunfire({ ground: field, isSoft: () => true });
    scene.add(gunfire);
    const trunks = new RoundObstacles(plantObstacles(spots, models, field, plantRule, BUSH_SPEED));
    const presence = new PlayerPresence();
    const bullets = new Bullets({ gunfire, solid, men, player: presence, trunks: trunks.all, ground: field, sounds: hits });
    const count = { shots: 0, men: 0, taken: 0 };
    const settings = { shootBack: false };
    const hurt = new HurtFlash(renderer.domElement);
    let shotHeard = false;
    new ReturnFire({
      guards: men, bullets, playSound: playGun, hits, ears: camera.position,
      onFired: () => (shotHeard = true),
      onHit: () => {
        count.taken++;
        hurt.hit();
        player.turn(0.03 + Math.random() * 0.03, (Math.random() - 0.5) * 0.12);
      },
    });
    let last: BulletHit | undefined;
    arms.onShot = (shot) => {
      shotHeard = true;
      last = bullets.fire(shot);
      count.shots++;
      if (last?.man) count.men++;
    };
    arms.onSound = (cue) => playGun(cue, 1);
    arms.onCase = (thrown) => gunfire.eject(thrown);
    arms.onKick = (up, left) => { if (walk.active) player.turn(up, left); };
    arms.wear('sleeves', 'sleeves-snowsuit');
    arms.wear('gloves', 'gloves-wool');
    arms.hold(GUNS[0]);

    const things = [
      { minX: x - width / 2, maxX: x + width / 2, minZ: z - depth / 2, maxZ: z + depth / 2 },
      ...crates.map((spot) => ({ minX: spot.x - 0.42, maxX: spot.x + 0.42, minZ: spot.z - 0.42, maxZ: spot.z + 0.42, maxY: spot.y + 0.54 })),
      ...drums.map((spot) => ({ minX: spot.x - 0.25, maxX: spot.x + 0.25, minZ: spot.z - 0.25, maxZ: spot.z + 0.25, maxY: spot.y + 0.9 })),
    ];
    blocksSight = sightBlocker(things, field);
    const blocks = boxObstacles([...things, ...men.map(({ space }) => space)]);
    const player = new FirstPersonController(camera, renderer.domElement, field, {
      limit: 80, slowdown: trunks.slowdown, clearView: plantSurfaces(spots, models, blocksView),
      obstacles: (position, radius) => {
        trunks.resolve(position, radius);
        blocks(position, radius);
      },
    });
    player.onStep = (kind) => steps.play('snow', kind, player.stance, Math.hypot(player.motor.velocity.x, player.motor.velocity.z));
    const walk = new WalkMode(ctx, player, () => {
      const hit = last ? `${last.what} at ${Math.round(last.distance)} m` : 'nothing yet';
      return `${arms.handling?.rounds ?? 0} rounds · ${count.men} hits on men from ${count.shots} shots · last hit: ${hit}${settings.shootBack ? ` · you were hit ${count.taken} times` : ''}\n${WEAPON_HELP} · Q crouch · C prone`;
    });
    const choose = (gun: string) => arms.take(gun);
    const { wishes, dispose: stopListening } = weaponControls(player, arms, GUNS, choose);

    const reset = () => {
      gunfire.clearMarks();
      for (const man of men) man.reset();
      Object.assign(count, { shots: 0, men: 0, taken: 0 });
      last = undefined;
    };
    for (const gun of GUNS) {
      gui.add({ go: () => { reset(); choose(gun); walk.start(SPAWN.x, SPAWN.z, new Vector3(MEN[0].x, field.heightAt(MEN[0].x, MEN[0].z) + 1.25, MEN[0].z)); } }, 'go').name(`Shoot: ${gun}`);
    }
    const look = () => {
      walk.stop();
      camera.position.set(-3, field.heightAt(-3, 3) + 2.2, 3);
      controls.target.set(0.5, 1.2, -12);
      controls.update();
    };
    gui.add(settings, 'shootBack').name('The men shoot back').onChange(reset);
    gui.add({ look }, 'look').name('View: the range');
    gui.add({ reset }, 'reset').name('Clear the marks');
    gui.add(sounds, 'volume', 0, 2);
    camera.far = 400;
    camera.updateProjectionMatrix();
    look();
    planting.update(camera);

    const wind = new Vector3(1, 0, 0.3);
    return {
      update(delta) {
        walk.update(delta);
        arms.shown = walk.active;
        if (walk.active) arms.update(delta, camera, wishes, player.stride);
        presence.update(delta, player.motor, player.stance);
        if (shotHeard) Object.assign(presence, { noise: SHOT_HEARD, danger: true });
        shotHeard = false;
        hurt.update(delta);
        men.forEach((man, i) => {
          lain[i] = man.down ? lain[i]! + delta : 0;
          if (lain[i]! > LYING) man.reset();
          man.update(delta, settings.shootBack && walk.active ? presence : undefined);
        });
        gunfire.update(delta, wind);
        sky.update(delta, wind);
        howl.setVolume(0.07);
        terrain.update(camera.position);
        planting.update(camera);
        steadySun(sun, sunFrom, camera.position);
      },
      dispose() {
        stopListening();
        walk.dispose();
        howl.dispose();
        sounds.dispose();
        gunfire.dispose();
        hurt.dispose();
        arms.dispose();
        for (const man of men) man.dispose();
        soldiers.dispose();
        planting.dispose();
        disposePlants(models.values());
        terrain.dispose();
        sky.dispose();
        wall.geometry.dispose();
        props.dispose();
        finishes.dispose();
      },
    };
  },
});
