import {
  Box3, BoxGeometry, CatmullRomCurve3, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, PointLight, SphereGeometry, Vector3,
  type Object3D,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { SoundPlayer } from '@lib/audio/SoundPlayer';
import { Breakable } from '@lib/damage/Breakable';
import { BurningFuse } from '@lib/effects/BurningFuse';
import { boxObstacles, type BoxObstacle } from '@lib/player/boxObstacles';
import { FirstPersonController } from '@lib/player/FirstPersonController';
import { defineScene } from '@playground/defineScene';
import { WalkMode } from '@playground/WalkMode';
import { BlastFeel } from '../game/blasts/BlastFeel';
import { BLASTS, type BlastName } from '../game/blasts/blasts';
import { FuseSound } from '../game/blasts/FuseSound';
import { Explosions } from '../game/blasts/Explosions';
import { PlayerSteps } from '../game/player/steps';
import { concrete } from './vemork-style/textures';
import { LIGHT_NAMES, Stage, type LightName } from './viewer/Stage';

// Three explosions that differ in kind: a grenade in snow, a charge in a room, and a fuel dump. The room is a
// stand-in, not the real cell room. See docs/missions/vemork.md.
const FUSE_SECONDS = 30;
const LAMP = 9; // brightness
const GRENADE = new Vector3(-10, 0.05, -7);
const CHARGE = new Vector3(0.4, 0.6, -9.75);
const FUEL = new Vector3(15, 0.4, -17);
const FRONT = -6; // z of the front wall of the room
const DOORWAY = { width: 1.1, height: 2.1 };
const WINDOW = new Vector3(2, 0.95, FRONT);
/** x, y, z of the middle, and size. */
const WALLS = [
  [-1.525, 1.4, FRONT, 1.95, 2.8, 0.25], [0, 2.45, FRONT, 1.1, 0.7, 0.25], [0.975, 1.4, FRONT, 0.85, 2.8, 0.25], // around the doorway
  [2, 0.475, FRONT, 1.2, 0.95, 0.25], [2, 2.575, FRONT, 1.2, 0.45, 0.25], [2.95, 1.4, FRONT, 0.7, 2.8, 0.25], // around the window
  [-2.625, 1.4, -8.25, 0.25, 2.8, 4.75], [3.425, 1.4, -8.25, 0.25, 2.8, 4.75], [0.4, 1.4, -10.75, 6.3, 2.8, 0.25],
  [-11.25, 1.3, -9.6, 1.45, 2.6, 0.25], [-8.75, 1.3, -9.6, 1.45, 2.6, 0.25], [-10, 2.35, -9.6, 1.05, 0.5, 0.25], // around the plank door
] as const;
const INSIDE = new Box3(new Vector3(-2.45, 0, -10.6), new Vector3(3.25, 2.75, FRONT - 0.15));

export default defineScene({
  title: 'Explosions',
  async setup(ctx) {
    const { scene, camera, controls, renderer, gui } = ctx;
    const loader = new GLTFLoader();
    const load = async (name: string) => (await loader.loadAsync(`assets/models/${name}.glb`)).scene;
    const [cell, door, window, charge, grenade, can] = await Promise.all(['cell', 'plank-door', 'factory-window', 'charge', 'grenade', 'fuel-can'].map(load)) as Group[] as [Group, Group, Group, Group, Group, Group];
    const stage = new Stage(12);
    stage.grid.visible = false;
    const snow = new Mesh(new PlaneGeometry(600, 600).rotateX(-Math.PI / 2), new MeshLambertMaterial({ color: 0xc4cad4 }));
    snow.position.y = -0.02;
    const explosions = new Explosions(stage);
    scene.add(stage, snow, explosions);

    const map = concrete();
    const wall = new MeshLambertMaterial({ map });
    const solid = (mesh: Mesh) => {
      mesh.castShadow = mesh.receiveShadow = true;
      scene.add(mesh);
      return mesh;
    };
    for (const [x, y, z, width, height, depth] of WALLS) solid(new Mesh(new BoxGeometry(width, height, depth), wall)).position.set(x, y, z);
    solid(new Mesh(new BoxGeometry(6.5, 0.2, 5.1), wall)).position.set(0.4, 2.9, -8.35);
    const floor = solid(new Mesh(new PlaneGeometry(5.8, 4.6).rotateX(-Math.PI / 2), wall));
    floor.position.set(0.4, 0.005, -8.35);
    const glass = new MeshBasicMaterial({ color: 0xffd9a0 });
    const bulb = new Mesh(new SphereGeometry(0.05, 10, 8), glass);
    bulb.position.set(0.4, 2.45, -8.2);
    const lamp = new PointLight(0xffc37a, LAMP, 6.5, 2);
    lamp.position.copy(bulb.position);
    lamp.castShadow = true; // or it would shine through the walls
    lamp.shadow.autoUpdate = false;
    lamp.shadow.needsUpdate = true;
    lamp.shadow.camera.near = 0.1;
    lamp.shadow.normalBias = 0.03;
    scene.add(bulb, lamp);

    // What can break
    const things: { thing: Breakable; middle: Vector3 }[] = [];
    const breakable = (thing: Breakable, x: number, y: number, z: number, height: number) => {
      thing.position.set(x, y, z);
      scene.add(thing);
      things.push({ thing, middle: new Vector3(x, y + height, z) });
      return thing;
    };
    const cells = [-0.84, -0.42, 0, 0.42, 0.84].map((x) => breakable(Breakable.fromModel(cell.clone(), { ground: stage, room: INSIDE }), CHARGE.x + x, 0, CHARGE.z - 0.17, 0.7));
    breakable(Breakable.fromModel(door, { ground: stage }), GRENADE.x, 0, -9.6, 1);
    breakable(Breakable.fromModel(window, { ground: stage }), WINDOW.x, WINDOW.y, WINDOW.z, 0.7);
    const stack = new Group();
    const cans: Object3D[] = [];
    for (let i = 0; i < 18; i++) {
      const one = can.clone();
      one.position.set((i % 3) * 0.42 - 0.42, Math.floor(i / 9) * 0.47, (Math.floor(i / 3) % 3) * 0.22 - 0.22);
      stack.add(one);
      if (i % 2 === 0) cans.push(one.clone());
    }
    const drumMaterial = new MeshLambertMaterial({ color: 0x3c4238 });
    for (const x of [-1.2, 1.15]) {
      const drum = new Mesh(new CylinderGeometry(0.29, 0.29, 0.88, 18).translate(0, 0.44, 0), drumMaterial);
      drum.position.x = x;
      stack.add(drum);
      cans.push(drum.clone());
    }
    breakable(new Breakable({ intact: stack, pieces: cans }, { ground: stage }), FUEL.x, 0, FUEL.z, 0.4);

    const charges = cells.map(({ position }) => {
      const one = charge.clone();
      one.rotation.x = -Math.PI / 2;
      one.position.set(position.x, CHARGE.y, position.z + 0.15);
      scene.add(one);
      return one;
    });
    grenade.position.copy(GRENADE);
    grenade.rotation.z = 1.4;
    scene.add(grenade);
    const fuse = new BurningFuse({
      path: new CatmullRomCurve3([[0.1, 0.01, -7.3], [0.35, 0.01, -7.8], [0.05, 0.01, -8.3], [0.5, 0.01, -8.8], [0.3, 0.012, -9.3], [0.4, 0.2, -9.52], [0.4, 0.58, -9.73]].map((at) => new Vector3(...at))),
      seconds: FUSE_SECONDS, radius: 0.005, sparks: explosions.sparks, smoke: explosions.smoke,
    });
    scene.add(fuse);

    const sounds = new SoundPlayer(camera);
    const [feel, hiss, steps] = await Promise.all([BlastFeel.load(camera, sounds, ['grenade', 'charge', 'fuel']), FuseSound.load(sounds), PlayerSteps.load(sounds)]);
    const obstacles: BoxObstacle[] = WALLS.filter(([, y, , , height]) => y - height / 2 < 1).map(([x, , z, w, , d]) => ({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 }));
    const player = new FirstPersonController(camera, renderer.domElement, stage, { limit: 200, obstacles: boxObstacles(obstacles) });
    player.onStep = (kind) => steps.play('snow', kind, player.stance, Math.hypot(player.motor.velocity.x, player.motor.velocity.z));
    const walk = new WalkMode(ctx, player, () => (fuse.burning ? `Fuse: ${Math.ceil(fuse.left)} s` : 'Walk up and look at what is left'));

    const settings = { light: 'night' as LightName, speed: 1, wind: 0.8 };
    let waiting: { name: BlastName; seconds: number } | undefined;
    const doorway = { place: new Vector3(0, DOORWAY.height * 0.6, FRONT + 0.1), out: new Vector3(0, 0, 1) };
    const blowUp = (name: BlastName) => {
      const at = { grenade: GRENADE, charge: CHARGE, fuel: FUEL }[name];
      const blast = BLASTS[name];
      for (const { thing, middle } of things) if (middle.distanceTo(at) < blast.breaksWithin) thing.break(at, blast.force);
      const inside = INSIDE.containsPoint(camera.position);
      explosions.explode(blast, at, name === 'charge' ? [doorway, doorway, { place: WINDOW.clone().add(new Vector3(0, 0.7, 0.1)), out: doorway.out }] : []);
      feel.explode(name, at, name === 'charge' && !inside);
      if (name === 'grenade') grenade.visible = false;
      if (name !== 'charge') return;
      fuse.destroy();
      lamp.intensity = 0; // hiding it would make every material rebuild
      glass.color.set(0x30302c);
      for (const one of charges) one.visible = false;
    };
    const mend = () => {
      waiting = undefined;
      for (const { thing } of things) thing.mend();
      for (const one of [...charges, grenade]) one.visible = true;
      lamp.intensity = LAMP;
      glass.color.set(0xffd9a0);
      fuse.reset();
    };
    const show = (x: number, z: number, target: Vector3, name?: BlastName, seconds = 2) => () => {
      mend();
      walk.start(x, z, target);
      if (name) waiting = { name, seconds };
      else fuse.light();
    };
    const atRoom = new Vector3(0.5, 1.4, FRONT);
    gui.add({ go: show(-9, 2.5, new Vector3(-10, 1, -7), 'grenade') }, 'go').name('Grenade in snow');
    gui.add({ go: show(-0.6, 3, atRoom, 'charge') }, 'go').name('Charge, seen from outside');
    gui.add({ go: show(0, -5, new Vector3(0.3, 0.2, -8.6)) }, 'go').name('Charge: 30 seconds to get out');
    gui.add({ go: show(7, 4, new Vector3(15, 3, -17), 'fuel') }, 'go').name('Fuel dump');
    gui.add({ go: show(40, 165, new Vector3(15, 6, -17), 'fuel') }, 'go').name('Fuel dump from 180 m');
    gui.add({ go: () => { mend(); explosions.wipe(); } }, 'go').name('Put everything back');
    gui.add({ stop: () => { walk.stop(); look(); } }, 'stop').name('Stop walking');
    gui.add(settings, 'speed', 0.05, 1, 0.05).name('slow motion');
    gui.add(settings, 'wind', 0, 6, 0.1);
    gui.add(settings, 'light', LIGHT_NAMES).onChange((name: LightName) => (scene.background = stage.light(name)));
    scene.background = stage.light(settings.light);
    const look = () => {
      camera.position.set(-3, 3, 7);
      controls.target.set(0, 1, -7);
      controls.update();
    };
    look();
    const wind = new Vector3();
    await explosions.prepare(renderer, scene, camera);

    return {
      update(delta) {
        walk.update(delta);
        const time = delta * settings.speed;
        if (waiting) {
          waiting.seconds -= delta;
          if (waiting.seconds <= 0) {
            const { name } = waiting;
            waiting = undefined;
            blowUp(name);
          }
        }
        if (fuse.update(time)) blowUp('charge');
        hiss.update(fuse, camera.position);
        for (const { thing } of things) thing.update(time);
        explosions.update(time, wind.set(settings.wind, 0, 0));
        feel.update(time);
      },
      dispose() {
        walk.dispose();
        hiss.dispose();
        sounds.dispose();
        fuse.dispose();
        explosions.dispose();
        map.dispose();
      },
    };
  },
});
