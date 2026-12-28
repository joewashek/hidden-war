import { BoxGeometry, Mesh, MeshLambertMaterial, Raycaster, Vector3 } from 'three';
import { SoundPlayer } from '@lib/audio/SoundPlayer';
import { FirstPersonController } from '@lib/player/FirstPersonController';
import { boxObstacles } from '@lib/player/boxObstacles';
import { defineScene } from '@playground/defineScene';
import { WalkMode } from '@playground/WalkMode';
import { Arms, type Slot } from '../game/arms/Arms';
import { loadWeaponSounds } from '../game/arms/loadWeaponSounds';
import { Gunfire } from '../game/gunfire/Gunfire';
import { HitSounds } from '../game/gunfire/HitSounds';
import { LIGHT_NAMES, Stage, type LightName } from './viewer/Stage';
import { WEAPON_HELP, weaponControls } from './viewer/weaponControls';

// The player's own arms and weapons: clothes, walls that nothing may poke through, and a range to shoot on.
const NONE = 'none';
const SLEEVES = ['sleeves-snowsuit', 'sleeves-battledress'];
const GUNS = ['thompson', 'colt', 'rifle'];
const GLOVES = ['gloves-wool'];
const START = new Vector3(0, 1.7, 2.5);
// x, z, width, height, depth
const WALLS = [[0, -2.5, 6, 2.6, 0.3], [-2.2, 0.2, 0.9, 0.9, 0.9], [2.4, -0.6, 0.3, 2.6, 3.5]] as const;
/** The range is behind the start. x and z of the men to hit, 10, 15 and 20 m away. */
const BACKSTOP = [0, 23.5, 16, 10, 0.3] as const;
const TARGETS = [[-2, 12.5], [0, 17.5], [2, 22.5]] as const;

export default defineScene({
  title: 'First-person arms',
  async setup(ctx) {
    const { scene, camera, controls, renderer, gui } = ctx;
    const arms = await Arms.load({ sleeves: SLEEVES, gloves: GLOVES, held: GUNS });
    arms.hold(GUNS[0]);
    const sounds = new SoundPlayer(camera);
    const [playSound, hitSounds] = await Promise.all([loadWeaponSounds(sounds, GUNS), HitSounds.load(sounds)]);
    arms.onSound = (cue) => playSound(cue, settings.speed);
    const stage = new Stage(6);
    stage.grid.visible = false;
    scene.add(stage, arms);
    const wood = new MeshLambertMaterial({ color: 0x7a746a });
    const solid: Mesh[] = [];
    for (const [x, z, width, height, depth] of [...WALLS, BACKSTOP]) {
      const wall = new Mesh(new BoxGeometry(width, height, depth), wood);
      wall.position.set(x, height / 2, z);
      wall.castShadow = wall.receiveShadow = true;
      scene.add(wall);
      solid.push(wall);
    }
    solid.at(-1)!.material = new MeshLambertMaterial({ color: 0xe4e2dc, emissive: 0x3a3a3a }); // pale, so the marks show
    const plank = new MeshLambertMaterial({ color: 0xb9a888 });
    const men = TARGETS.map(([x, z]) => [[0.46, 1.45, 0.725], [0.2, 0.26, 1.6]].map(([width, height, middle]) => {
      const part = new Mesh(new BoxGeometry(width, height, 0.05), plank);
      part.position.set(x, middle!, z);
      part.castShadow = part.receiveShadow = true;
      scene.add(part);
      return part;
    })).flat();

    const gunfire = new Gunfire({ ground: stage });
    scene.add(gunfire);
    const ray = new Raycaster();
    let shots = 0;
    let hits = 0;
    const clearMarks = () => {
      gunfire.clearMarks();
      shots = hits = 0;
    };
    arms.onCase = (thrown) => gunfire.eject(thrown);
    arms.onShot = ({ from, direction, muzzle, weapon }) => {
      gunfire.shoot(muzzle, direction, weapon.look);
      ray.set(from, direction);
      const hit = ray.intersectObjects([...solid, ...men], false)[0];
      const man = men.some((part) => part === hit?.object);
      if (hit) {
        const what = man ? 'wood' : 'concrete';
        gunfire.hit(what, hit.point, hit.face!.normal, direction);
        hitSounds.play(what, hit.point, hit.distance, settings.speed);
      }
      if (man) hits++;
      shots++;
    };

    const player = new FirstPersonController(camera, renderer.domElement, stage, {
      limit: 9,
      obstacles: boxObstacles(WALLS.map(([x, z, w, , d]) => ({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 }))),
    });
    const walk = new WalkMode(ctx, player, () => `${arms.handling!.rounds} rounds · ${hits} of ${shots} hit\n${WEAPON_HELP}`);
    const { wishes, dispose: stopListening } = weaponControls(player, arms, GUNS, (gun) => choose(gun));
    arms.onKick = (up, left) => { if (walk.active) player.turn(up, left); };
    const eye = camera.clone(); // where the arms stay while they are looked at from outside

    const settings = { sleeves: SLEEVES[0]!, gloves: GLOVES[0]!, light: 'day' as LightName, view: 'player' as 'player' | 'outside', speed: 1, weapon: GUNS[0]! };
    const choose = (gun: string) => {
      settings.weapon = gun;
      arms.take(gun);
    };
    const wear = (slot: Slot) => arms.wear(slot, settings[slot] === NONE ? undefined : settings[slot]);
    const look = () => {
      eye.position.copy(START);
      eye.rotation.set(0, 0, 0);
      camera.near = 0.03;
      camera.updateProjectionMatrix();
      controls.minDistance = 0.1;
      controls.maxPolarAngle = Math.PI;
      if (settings.view === 'player') {
        camera.position.copy(START);
        controls.target.set(START.x, START.y, START.z - 0.4);
      } else {
        camera.position.copy(START).add(new Vector3(-0.75, 0.15, -0.8));
        controls.target.copy(START).add(new Vector3(-0.02, -0.2, -0.4));
      }
      controls.update();
    };
    gui.add({ shoot: () => walk.start(START.x, START.z, new Vector3(0, 1.3, 17.5)) }, 'shoot').name('Shooting range');
    gui.add({ clear: clearMarks }, 'clear').name('Clear the marks');
    gui.add({ walk: () => walk.start(START.x, START.z, new Vector3(0, 1.6, -2)) }, 'walk').name('Walk around');
    gui.add({ stop: () => { walk.stop(); look(); } }, 'stop').name('Stop walking');
    gui.add(settings, 'view', { "through the player's eyes": 'player', 'from outside (drag to turn)': 'outside' }).onChange(() => { walk.stop(); look(); });
    gui.add(settings, 'weapon', GUNS).listen().onChange(choose);
    gui.add(wishes, 'raised').listen();
    gui.add(wishes, 'aim').listen();
    gui.add(wishes, 'trigger').name('hold the trigger').listen();
    gui.add({ reload: () => arms.reload() }, 'reload').name('Reload (after firing)');
    gui.add(settings, 'speed', 0.1, 1, 0.1).name('slow motion');
    gui.add(settings, 'sleeves', [...SLEEVES, NONE]).onChange(() => wear('sleeves'));
    gui.add(settings, 'gloves', [...GLOVES, NONE]).onChange(() => wear('gloves'));
    gui.add(settings, 'light', LIGHT_NAMES).onChange((name: LightName) => (scene.background = stage.light(name)));
    scene.background = stage.light(settings.light);
    wear('sleeves');
    wear('gloves');
    look();

    return {
      update(delta) {
        walk.update(delta);
        const time = delta * settings.speed;
        if (walk.active) arms.update(time, camera, wishes, player.stride);
        else arms.update(time, settings.view === 'player' ? camera : eye, wishes);
        gunfire.update(time);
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
