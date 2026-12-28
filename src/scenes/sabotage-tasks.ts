import {
  BoxGeometry, BufferGeometry, CatmullRomCurve3, CylinderGeometry, Euler, Group, Mesh, MeshLambertMaterial, MeshPhongMaterial, Quaternion,
  TorusGeometry, TubeGeometry, Vector3, type Material,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { SoundPlayer } from '@lib/audio/SoundPlayer';
import { Flame } from '@lib/effects/Flame';
import { defineScene } from '@playground/defineScene';
import { Arms, type Slot } from '../game/arms/Arms';
import { loadWeaponSounds } from '../game/arms/loadWeaponSounds';
import { TASKS, type Task, type TaskName } from '../game/arms/tasks';
import { LIGHT_NAMES, Stage, type LightName } from './viewer/Stage';

// Work without a gun: cutting a chain, forcing a door, placing a charge and lighting its fuse. The gate, door
// and cells are stand-ins to work on, not the real ones. See docs/missions/vemork.md.
const NONE = 'none';
const SLEEVES = ['sleeves-snowsuit', 'sleeves-battledress'];
const GLOVES = ['gloves-wool'];
const FUSE_SECONDS = 30;
const CELL = { radius: 0.127, height: 1.27 }; // about 10 in across and 50 in tall, as documented
const CHAIN = new Vector3(-2.2, 1.34, 0);
const DOOR = new Vector3(0, 1.45, 0);
const CHARGE = new Vector3(2.2, 0.55, 0);
/** Where the end of the fuse is held out for the match. */
const FUSE_END = new Vector3(2.2, 0.68, 0.17);

export default defineScene({
  title: 'Sabotage tasks',
  async setup(ctx) {
    const { scene, camera, controls, gui } = ctx;
    const [arms, chargeFile] = await Promise.all([
      Arms.load({ sleeves: SLEEVES, gloves: GLOVES, held: ['colt'], tools: ['cutters', 'charge', 'matches'] }),
      new GLTFLoader().loadAsync('assets/models/charge.glb'),
    ]);
    arms.hold('colt');
    const sounds = new SoundPlayer(camera);
    const playSound = await loadWeaponSounds(sounds, ['colt'], ['cut', 'shove', 'placeCharge', 'lightFuse']);
    arms.onSound = (cue) => playSound(cue, settings.speed);
    const stage = new Stage(4);
    stage.grid.visible = false;
    scene.add(stage, arms);

    const wood = new MeshLambertMaterial({ color: 0x6b5a45 });
    const wall = new MeshLambertMaterial({ color: 0x87857f });
    const iron = new MeshPhongMaterial({ color: 0x3c4046, specular: 0x555555, shininess: 30 });
    const steel = new MeshPhongMaterial({ color: 0x9aa0a4, specular: 0x999999, shininess: 60 });
    const cord = new MeshLambertMaterial({ color: 0x2a2724 });
    const add = (geometry: BufferGeometry, material: Material, x: number, y: number, z: number, to: Group | typeof scene = scene) => {
      const mesh = new Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = true;
      to.add(mesh);
      return mesh;
    };

    // Gate: two leaves of bars, chained together in the middle
    for (const side of [-1, 1]) {
      const near = CHAIN.x + side * 0.13;
      add(new BoxGeometry(0.05, 2, 0.05), iron, near, 1, -0.03);
      add(new BoxGeometry(0.05, 2, 0.05), iron, near + side * 0.75, 1, -0.03);
      for (const y of [0.15, 1.0, 1.95]) add(new BoxGeometry(0.75, 0.04, 0.03), iron, near + side * 0.375, y, -0.03);
      for (let i = 1; i < 6; i++) add(new CylinderGeometry(0.008, 0.008, 1.8, 6), iron, near + side * i * 0.125, 1.05, -0.03);
    }
    const link = new TorusGeometry(0.0135, 0.0036, 6, 12).scale(1.5, 1, 1);
    const halves = [-1, 1].map((side) => {
      const half = new Group();
      half.position.set(CHAIN.x + side * 0.14, CHAIN.y + 0.012, 0.012);
      for (let i = 0; i < 4; i++) add(link, iron, -side * (0.016 + i * 0.031), -0.0015 * i, 0, half).rotation.x = (i % 2) * Math.PI / 2;
      scene.add(half);
      return half;
    });
    const middle = add(link, iron, CHAIN.x, CHAIN.y, 0.006);

    // Door in a piece of wall
    for (const [x, width] of [[-0.95, 0.9], [0.95, 0.9]] as const) add(new BoxGeometry(width, 2.6, 0.25), wall, DOOR.x + x, 1.3, -0.13);
    add(new BoxGeometry(1, 0.55, 0.25), wall, DOOR.x, 2.325, -0.13);
    const hinge = new Group();
    hinge.position.set(DOOR.x + 0.5, 0, -0.04);
    scene.add(hinge);
    for (let i = 0; i < 5; i++) add(new BoxGeometry(0.192, 2.02, 0.045), wood, -0.1 - i * 0.2, 1.03, 0, hinge);
    for (const y of [0.35, 1.7]) add(new BoxGeometry(0.9, 0.06, 0.012), iron, -0.45, y, 0.028, hinge);
    add(new CylinderGeometry(0.012, 0.012, 0.12, 8).rotateZ(Math.PI / 2), iron, -0.88, 1.02, 0.06, hinge);

    // Cells, the middle one to be blown up
    const back = CHARGE.z - CELL.radius;
    for (const x of [-0.42, 0, 0.42]) {
      add(new CylinderGeometry(CELL.radius, CELL.radius, CELL.height, 24), steel, CHARGE.x + x, CELL.height / 2 + 0.08, back);
      for (const y of [0.1, CELL.height + 0.06]) add(new CylinderGeometry(CELL.radius + 0.018, CELL.radius + 0.018, 0.035, 24), iron, CHARGE.x + x, y, back);
      add(new CylinderGeometry(0.014, 0.014, 0.35, 8), iron, CHARGE.x + x, CELL.height + 0.24, back);
    }

    // What the hands leave behind
    const placed = chargeFile.scene;
    placed.visible = false;
    placed.traverse((object) => { object.castShadow = object.receiveShadow = true; });
    const fusePath = new CatmullRomCurve3([
      FUSE_END, new Vector3(2.215, 0.645, 0.155), new Vector3(2.29, 0.565, 0.12), new Vector3(2.375, 0.50, 0.06), new Vector3(2.40, 0.515, 0.025), new Vector3(2.375, 0.545, 0.012),
    ]);
    const fuse = add(new TubeGeometry(fusePath, 60, 0.0028, 6), cord, 0, 0, 0);
    fuse.visible = false;
    const spark = new Flame(0.022, 0.12, 2);
    scene.add(spark);

    const state = { cutFor: -1, hitFor: -1, forcedFor: -1, burnt: -1 };
    const reset = () => {
      Object.assign(state, { cutFor: -1, hitFor: -1, forcedFor: -1, burnt: -1 });
      placed.visible = fuse.visible = false;
      middle.visible = true;
      fuse.geometry.setDrawRange(0, Infinity);
    };
    arms.onTask = (event, tool) => {
      if (event === 'cut') state.cutFor = 0;
      if (event === 'hit') state.hitFor = 0;
      if (event === 'forced') state.forcedFor = 0;
      if (event === 'lit') state.burnt = 0;
      if (event === 'placed' && tool) {
        tool.matrixWorld.decompose(placed.position, placed.quaternion, placed.scale);
        scene.add(placed);
        placed.visible = fuse.visible = true;
      }
    };

    // Where the eyes go for each task, so that its target is where the hands will be
    const eye = camera.clone();
    const from = { position: new Vector3(), quaternion: new Quaternion() };
    const to = { position: new Vector3(0, 1.7, 1.9), quaternion: new Quaternion() };
    let moved = 1;
    let waiting: TaskName | undefined;
    const go = (position: Vector3, lookDown: number) => {
      from.position.copy(eye.position);
      from.quaternion.copy(eye.quaternion);
      to.position.copy(position);
      to.quaternion.setFromEuler(new Euler(-lookDown, 0, 0));
      moved = 0;
    };
    const start = (name: TaskName, target: Vector3) => {
      if (arms.task || waiting) return;
      const task: Task = TASKS[name];
      go(target.clone().add(new Vector3(0, task.target.below, task.target.ahead)), task.lookDown);
      waiting = name;
    };
    eye.position.copy(to.position);
    eye.quaternion.identity();

    const settings = { view: 'player' as 'player' | 'outside', speed: 1, sleeves: SLEEVES[0]!, gloves: GLOVES[0]!, light: 'lamp' as LightName };
    const wear = (slot: Slot) => arms.wear(slot, settings[slot] === NONE ? undefined : settings[slot]);
    const look = () => {
      controls.enabled = settings.view === 'outside';
      camera.near = 0.03;
      camera.updateProjectionMatrix();
      controls.minDistance = 0.1;
      if (settings.view === 'player') return;
      controls.target.copy(to.position).add(new Vector3(0, -0.25, -0.4));
      camera.position.copy(to.position).add(new Vector3(-0.8, 0.15, -0.1));
      controls.update();
    };
    gui.add({ run: () => start('cut', CHAIN) }, 'run').name('Cut the chain');
    gui.add({ run: () => start('shove', DOOR) }, 'run').name('Force the door');
    gui.add({ run: () => { if (!placed.visible) start('placeCharge', CHARGE); } }, 'run').name('Place the charge');
    gui.add({ run: () => { if (placed.visible && state.burnt < 0) start('lightFuse', FUSE_END); } }, 'run').name('Light its fuse');
    gui.add({ run: reset }, 'run').name('Put everything back');
    gui.add(settings, 'view', { "through the player's eyes": 'player', 'from outside (drag to turn)': 'outside' }).onChange(look);
    gui.add(settings, 'speed', 0.1, 1, 0.1).name('slow motion');
    gui.add(settings, 'sleeves', [...SLEEVES, NONE]).onChange(() => wear('sleeves'));
    gui.add(settings, 'gloves', [...GLOVES, NONE]).onChange(() => wear('gloves'));
    gui.add(settings, 'light', LIGHT_NAMES).onChange((name: LightName) => (scene.background = stage.light(name)));
    scene.background = stage.light(settings.light);
    stage.position.x = -0.6; // the lamp is over the middle of the row
    wear('sleeves');
    wear('gloves');
    look();

    const ease = (t: number) => t * t * (3 - 2 * t);
    return {
      update(delta) {
        const time = Math.min(delta, 0.1) * settings.speed;
        if (moved < 1) {
          moved = Math.min(moved + time / 0.7, 1);
          eye.position.lerpVectors(from.position, to.position, ease(moved));
          eye.quaternion.slerpQuaternions(from.quaternion, to.quaternion, ease(moved));
          if (moved === 1 && waiting) {
            arms.perform(waiting);
            waiting = undefined;
          }
        }
        const busy = arms.task !== undefined;
        eye.position.z = moved < 1 ? eye.position.z : to.position.z - arms.lunge;
        arms.update(time, eye);
        if (busy && !arms.task) go(to.position.clone().setY(1.7).setZ(Math.max(to.position.z, 1)), 0); // looks up again

        for (const key of ['cutFor', 'hitFor', 'forcedFor', 'burnt'] as const) if (state[key] >= 0) state[key] += time;
        // The cut chain swings down on both sides
        const swing = state.cutFor < 0 ? 0 : 1 - Math.exp(-state.cutFor * 3.5) * Math.cos(state.cutFor * 11);
        halves.forEach((half, i) => (half.rotation.z = (i === 0 ? -1 : 1) * swing * 1.5));
        middle.visible = state.cutFor < 0;
        // The door shakes at the first blow and bursts open at the second
        const shake = state.hitFor < 0 ? 0 : 0.03 * Math.exp(-state.hitFor * 9) * Math.cos(state.hitFor * 40);
        const open = state.forcedFor < 0 ? 0 : 1.75 * (1 - Math.exp(-state.forcedFor * 5)) - 0.12 * Math.sin(Math.min(state.forcedFor * 5, Math.PI)) ** 2;
        hinge.rotation.y = -(shake + open);
        // The fuse burns away behind its spark
        const left = Math.min(Math.max(state.burnt / FUSE_SECONDS, 0), 1);
        const burning = state.burnt >= 0 && left < 1;
        if (state.burnt >= 0) {
          fuse.geometry.setDrawRange(Math.floor(left * 60) * 36, Infinity);
          fusePath.getPoint(left, spark.position);
        }
        spark.update(time, burning && fuse.visible);
        if (settings.view === 'player') {
          camera.position.copy(eye.position);
          camera.quaternion.copy(eye.quaternion);
        }
      },
      dispose() {
        spark.dispose();
        sounds.dispose();
        arms.dispose();
      },
    };
  },
});
