import { BoxGeometry, Mesh, MeshLambertMaterial, Raycaster, RepeatWrapping, SphereGeometry, Vector3, type Texture } from 'three';
import { SoundPlayer } from '@lib/audio/SoundPlayer';
import { CHIMNEY_SMOKE, kickSnow, Plume, STEAM } from '@lib/effects/Plume';
import { FirstPersonController } from '@lib/player/FirstPersonController';
import { boxObstacles } from '@lib/player/boxObstacles';
import { paintTexture, tileFbm } from '@lib/textures/proceduralTexture';
import { defineScene } from '@playground/defineScene';
import { WalkMode } from '@playground/WalkMode';
import { Arms } from '../game/arms/Arms';
import { loadWeaponSounds } from '../game/arms/loadWeaponSounds';
import { Gunfire } from '../game/gunfire/Gunfire';
import { HitSounds } from '../game/gunfire/HitSounds';
import type { Surface } from '../game/gunfire/surfaces';
import { PlayerSteps } from '../game/player/steps';
import { concrete, snow, steelDoor } from './vemork-style/textures';
import { LIGHT_NAMES, Stage, type LightName } from './viewer/Stage';
import { WEAPON_HELP, weaponControls } from './viewer/weaponControls';

// Shooting at night into the four surfaces, with smoke and steam that use the same particles.
const GUNS = ['thompson', 'colt', 'rifle'];
const START = new Vector3(0, 1.7, 1);
const AWAY = -7; // z of the targets
const TARGETS: readonly [surface: Surface, x: number][] = [['snow', -5.4], ['concrete', -1.8], ['wood', 1.8], ['metal', 5.4]];
const PIPE = new Vector3(3.6, 1.1, -6.6);
const CHIMNEY = new Vector3(-1.8, 3.9, -8.4);

const planks = () => paintTexture(256, (u, v) => {
  const plank = Math.floor(u * 8);
  const across = (u * 8) % 1;
  const grain = tileFbm(u, v * 0.15 + plank * 0.37, 64, 3, 71);
  const tone = (0.72 + (plank * 37 % 11) / 30 + (grain - 0.5) * 0.5) * (across < 0.05 ? 0.3 : 1);
  return [0.46 * tone, 0.36 * tone, 0.25 * tone];
});

export default defineScene({
  title: 'Gunfire',
  async setup(ctx) {
    const { scene, camera, controls, renderer, gui } = ctx;
    const arms = await Arms.load({ sleeves: ['sleeves-snowsuit'], gloves: ['gloves-wool'], held: GUNS });
    arms.wear('sleeves', 'sleeves-snowsuit');
    arms.wear('gloves', 'gloves-wool');
    arms.hold('rifle');
    const sounds = new SoundPlayer(camera);
    const [playSound, hits, steps] = await Promise.all([loadWeaponSounds(sounds, GUNS), HitSounds.load(sounds), PlayerSteps.load(sounds)]);
    arms.onSound = (cue) => playSound(cue, settings.speed);
    const stage = new Stage(8);
    stage.grid.visible = false;
    const gunfire = new Gunfire({ ground: stage, isSoft: () => true });
    scene.add(stage, arms, gunfire);

    const textures: Record<Surface, Texture> = { snow: snow(), concrete: concrete(), wood: planks(), metal: steelDoor() };
    const kinds = new Map<Mesh, Surface>();
    for (const [surface, x] of TARGETS) {
      const map = textures[surface];
      map.wrapS = map.wrapT = RepeatWrapping;
      const bank = surface === 'snow';
      const target = new Mesh(bank ? new SphereGeometry(1, 40, 24).scale(1.7, 2.3, 1.1) : new BoxGeometry(3.2, 2.8, 0.25), new MeshLambertMaterial({ map }));
      target.position.set(x, bank ? 0 : 1.4, AWAY);
      target.castShadow = target.receiveShadow = true;
      scene.add(target);
      kinds.set(target, surface);
    }
    const iron = new MeshLambertMaterial({ color: 0x3a3d40 });
    for (const [place, width, height] of [[PIPE, 0.12, 1.1], [CHIMNEY, 0.5, 3.9]] as const) {
      const pipe = new Mesh(new BoxGeometry(width, height, width), iron);
      pipe.position.set(place.x, height / 2, place.z);
      scene.add(pipe);
      kinds.set(pipe, 'metal');
    }
    const plumes = [new Plume(gunfire.smoke, PIPE, STEAM), new Plume(gunfire.smoke, CHIMNEY, CHIMNEY_SMOKE)];

    const settings = { light: 'night' as LightName, speed: 1, tracers: false, plumes: true, wind: 0.6, weapon: 'rifle' };
    const ray = new Raycaster();
    const normal = new Vector3();
    arms.onCase = (thrown) => gunfire.eject(thrown);
    const strike = (what: Surface, from: Vector3, end: Vector3, direction: Vector3) => {
      gunfire.hit(what, end, normal, direction);
      hits.play(what, end, end.distanceTo(from), settings.speed);
    };
    arms.onShot = ({ from, direction, muzzle, weapon }) => {
      gunfire.shoot(muzzle, direction, weapon.look);
      ray.set(from, direction);
      const hit = ray.intersectObjects([...kinds.keys()], false)[0];
      const end = from.clone().addScaledVector(direction, 60);
      if (hit) {
        end.copy(hit.point);
        normal.copy(hit.face!.normal);
        strike(kinds.get(hit.object as Mesh)!, from, end, direction);
      } else if (direction.y < -0.02) { // the snow on the ground
        end.copy(from).addScaledVector(direction, -from.y / direction.y);
        normal.set(0, 1, 0);
        strike('snow', from, end, direction);
      }
      if (settings.tracers) gunfire.trace(muzzle, end);
    };

    const player = new FirstPersonController(camera, renderer.domElement, stage, {
      limit: 12,
      obstacles: boxObstacles(TARGETS.map(([, x]) => ({ minX: x - 1.7, maxX: x + 1.7, minZ: AWAY - 0.9, maxZ: AWAY + 0.9 }))),
    });
    const choose = (gun: string) => {
      settings.weapon = gun;
      arms.take(gun);
    };
    const { wishes, dispose: stopListening } = weaponControls(player, arms, GUNS, choose);
    arms.onKick = (up, left) => { if (walk.active) player.turn(up, left); };
    player.onStep = (kind) => {
      const { position, velocity } = player.motor;
      const speed = Math.hypot(velocity.x, velocity.z);
      steps.play('snow', kind, player.stance, speed);
      const forward = new Vector3(velocity.x, 0, velocity.z);
      if (speed > 0) forward.divideScalar(speed);
      if (player.stance !== 'prone') kickSnow(gunfire.smoke, new Vector3(position.x, position.y + 0.04, position.z).addScaledVector(forward, 0.25), forward, kind === 'land' ? 1.2 : Math.min(speed / 6, 1));
    };
    const walk = new WalkMode(ctx, player, () => `${arms.handling!.rounds} rounds\n${WEAPON_HELP}`);
    const wind = new Vector3();

    for (const [surface, x] of TARGETS) {
      gui.add({ go: () => walk.start(x, AWAY + 5.5, new Vector3(x, 1.35, AWAY)) }, 'go').name(`Shoot at: ${surface}`);
    }
    gui.add({ go: () => walk.start(START.x, START.z, new Vector3(0, 1.4, AWAY)) }, 'go').name('Shoot: all four');
    gui.add({ stop: () => { walk.stop(); look(); } }, 'stop').name('Stop walking');
    gui.add({ clear: () => gunfire.clearMarks() }, 'clear').name('Clear the marks');
    gui.add(settings, 'weapon', GUNS).listen().onChange(choose);
    gui.add(settings, 'speed', 0.05, 1, 0.05).name('slow motion');
    gui.add(settings, 'tracers');
    gui.add(settings, 'plumes').name('smoke and steam');
    gui.add(settings, 'wind', 0, 6, 0.1);
    gui.add(settings, 'light', LIGHT_NAMES).onChange((name: LightName) => (scene.background = stage.light(name)));
    scene.background = stage.light(settings.light);
    const look = () => {
      camera.position.copy(START);
      controls.target.set(0, 1.5, -2);
      controls.update();
    };
    look();

    return {
      update(delta) {
        walk.update(delta);
        const time = delta * settings.speed;
        arms.update(time, camera, wishes, walk.active ? player.stride : undefined);
        if (settings.plumes) for (const plume of plumes) plume.update(time);
        gunfire.update(time, wind.set(settings.wind, 0, 0));
      },
      dispose() {
        stopListening();
        walk.dispose();
        sounds.dispose();
        gunfire.dispose();
        arms.dispose();
      },
    };
  },
});
