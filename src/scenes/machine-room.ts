import { AdditiveBlending, HemisphereLight, Mesh, MeshBasicMaterial, PointLight, Sprite, SpriteMaterial, Vector3, type BufferGeometry } from 'three';
import { LineSound } from '@lib/audio/LineSound';
import { SoundPlayer } from '@lib/audio/SoundPlayer';
import { block } from '@lib/models/block';
import { pipeRun, type PipeRun } from '@lib/models/pipeRun';
import { aim, Props, type PropSpot } from '@lib/models/Props';
import { boxObstacles } from '@lib/player/boxObstacles';
import { FirstPersonController } from '@lib/player/FirstPersonController';
import { Decals, type Decal, type DecalKind } from '@lib/render/Decals';
import { defineScene } from '@playground/defineScene';
import { WalkMode } from '@playground/WalkMode';
import { joined, steelLeaf } from '../game/places/building';
import { createSign } from '../game/places/signs';
import { Finishes } from '../game/places/textures';
import { glow } from './vemork-style/textures';

// A made-up machine room, to test indoor surfaces, props and light. Not a room at Vemork.
const [W, D, H] = [5, 3.5, 4]; // half width, half depth, height
const LAMPS = [new Vector3(-2, H, 0.5), new Vector3(1.9, H, 0.5), new Vector3(4, H, 2.2)];
const PUMPS = [-2.6, 0.7];
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

export default defineScene({
  title: 'Machine room',
  async setup(ctx) {
    const { scene, camera, controls, renderer, gui } = ctx;
    scene.background = null;
    const finishes = await Finishes.load();
    const { pictures } = finishes;
    const props = await Props.load(['pump', 'pipes', 'switchboard', 'desk', 'crate', 'drum', 'bulb-lamp'].map((name) => `assets/models/${name}.glb`), { detail: pictures.detail });

    // Room
    const plaster: BufferGeometry[] = [
      block([-W - 0.3, W + 0.3], [0, H], [D, D + 0.3]), block([-W - 0.3, -W], [0, H], [-D, D]), block([W, W + 0.3], [0, H], [-D, D]),
      block([-W, W], [0, 1.9], [-D - 0.3, -D]), block([-W, W], [3.3, H], [-D - 0.3, -D]),
    ];
    const glass: BufferGeometry[] = [];
    const frame: BufferGeometry[] = [];
    for (let i = 0; i < 4; i++) {
      const x = -3.75 + i * 2.5;
      plaster.push(block([x - 1.25, x - 0.8], [1.9, 3.3], [-D - 0.3, -D]), block([x + 0.8, x + 1.25], [1.9, 3.3], [-D - 0.3, -D]));
      glass.push(block([x - 0.8, x + 0.8], [1.9, 3.3], [-D - 0.22, -D - 0.2]));
      for (let k = 0; k <= 4; k++) frame.push(block([x - 0.81 + k * 0.4, x - 0.78 + k * 0.4], [1.9, 3.3], [-D - 0.2, -D - 0.15]));
      for (let k = 0; k <= 3; k++) frame.push(block([x - 0.8, x + 0.8], [1.9 + k * 0.457, 1.93 + k * 0.457], [-D - 0.2, -D - 0.15]));
    }
    const dado = [
      block([-W, W], [0, 1.35], [D - 0.012, D]), block([-W, -W + 0.012], [0, 1.35], [-D, D]), block([W - 0.012, W], [0, 1.35], [-D, D]), block([-W, W], [0, 1.35], [-D, -D + 0.012]),
    ];
    const concrete = [block([-W, W], [H, H + 0.2], [-D, D])];
    for (const x of [-W + 0.2, 0, W - 0.2]) concrete.push(block([x - 0.2, x + 0.2], [H - 0.35, H], [-D, D]), block([x - 0.2, x + 0.2], [0, H - 0.35], [-D, -D + 0.22]));
    scene.add(
      joined(plaster, finishes.of('plaster', { tint: 0xd8d4c4, patches: 0.4 })), joined(dado, finishes.of('metal-painted', { tint: 0xd8cfd4, patches: 0.5, size: 1.7 })),
      joined(concrete, finishes.of('concrete-boards', { tint: 0xd8d6d0 })), joined([block([-W, W], [-0.2, 0], [-D, D])], finishes.of('concrete-floor', { patches: 0.5 })),
      joined(glass, finishes.of('ice', { tint: 0x2a3340, shine: 0.8 })), joined(frame, finishes.of('metal-painted', { tint: 0x8d9696 })),
    );
    const steel = { plate: finishes.of('metal-painted', { tint: 0xb9c2c0 }), band: finishes.of('metal-rusty', { tint: 0xc9cfcf }) };
    const door = steelLeaf(1, 2.1, 1, steel);
    door.rotation.y = Math.PI;
    door.position.set(-1.5, 0, D - 0.03);
    const doorway = joined([block([-2.6, -2.5], [0, 2.2], [D - 0.08, D]), block([-1.5, -1.4], [0, 2.2], [D - 0.08, D]), block([-2.6, -1.4], [2.1, 2.2], [D - 0.08, D])], steel.band);
    scene.add(door, doorway);

    // Machines and their pipes
    const pipes: PipeRun = { straight: [], elbow: [], flange: [] };
    const lay = (...points: Vector3[]) => {
      const run = pipeRun(points);
      for (const kind of ['straight', 'elbow', 'flange'] as const) pipes[kind].push(...run[kind]);
    };
    const [back, high] = [-D + 0.42, 3.15];
    const valves: PropSpot[] = [];
    const wheels: PropSpot[] = [];
    const tees: PropSpot[] = [];
    const [upwards, out] = [v(0, 1, 0), v(0, 0, 1)];
    const valve = (at: Vector3, along: Vector3, stem: Vector3) => {
      const facing = aim(along, stem);
      valves.push({ ...xyz(at), facing });
      wheels.push({ ...xyz(at.clone().addScaledVector(stem, 0.3)), facing });
    };
    let from = -W;
    for (const x of PUMPS) {
      const outlet = v(x + 0.39, 0.94, -1.24);
      lay(outlet, v(outlet.x, high, outlet.z), v(outlet.x, high, back + 0.2));
      valve(v(outlet.x, 1.55, outlet.z), upwards, out);
      tees.push({ x: outlet.x, y: high, z: back, facing: aim(v(1, 0, 0), out) });
      lay(v(from, high, back), v(outlet.x - 0.2, high, back));
      from = outlet.x + 0.2;
      lay(v(x + 0.7, 0.52, -1.4), v(x + 1.12, 0.52, -1.4), v(x + 1.12, -0.1, -1.4));
    }
    lay(v(from, high, back), v(W, high, back));
    lay(v(-W + 0.3, 0, back), v(-W + 0.3, 2.7, back), v(W, 2.7, back)); // a second one below it
    valve(v(-1.05, 2.7, back), v(1, 0, 0), out);
    const brackets = [-3.6, -1.9, 0.4, 2.6, 4.2].flatMap((x) => [2.7, high].map((y) => ({ x, y, z: back })));
    scene.add(
      props.many('pump', PUMPS.map((x) => ({ x, y: 0, z: -1.4 }))), props.many('straight', pipes.straight), props.many('elbow', pipes.elbow), props.many('flange', pipes.flange),
      props.many('tee', tees), props.many('valve', valves), props.many('wheel', wheels), props.many('bracket', brackets),
      props.many('switchboard', [{ x: -W + 0.012, y: 0, z: 1.1, turn: Math.PI / 2 }]),
      props.many('desk', [{ x: W - 0.42, y: 0, z: 1.7, turn: -Math.PI / 2 }]), props.many('chair', [{ x: W - 1.05, y: 0, z: 1.6, turn: Math.PI / 2 + 0.35 }]),
      props.many('crate', [{ x: 4.3, y: 0, z: -2.6 }, { x: 4.25, y: 0.54, z: -2.62, turn: 0.2 }, { x: 3.3, y: 0, z: -2.7, turn: -0.12 }]),
      props.many('drum', [{ x: 1.5, y: 0, z: 3.05 }, { x: 2.15, y: 0, z: 3.1, turn: 2 }]),
    );
    const sign = createSign('high-voltage');
    sign.rotation.y = Math.PI / 2;
    sign.position.set(-W, 2.45, 1.1);
    const second = createSign('no-entry');
    second.rotation.y = Math.PI;
    second.position.set(-2, 2.5, D);
    scene.add(sign, second);

    // Wear
    const marks: Decal[] = [];
    const mark = (kind: DecalKind, at: Vector3, normal: Vector3, width: number, height = width, turn = 0) => marks.push({ kind, at, normal, width, height, turn });
    const [toFront, toBack, toRight, toLeft] = [v(0, 0, 1), v(0, 0, -1), v(1, 0, 0), v(-1, 0, 0)];
    for (const x of PUMPS) {
      mark('oil', v(x + 0.6, 0, -0.85), upwards, 1, 0.8, x);
      mark('dirt', v(x, 0.001, -0.8), upwards, 2.6, 1.6);
      mark('rust', v(x + 1.12, 0.002, -1.4), upwards, 0.5);
    }
    for (const [x, z, turn] of [[-3.6, 1.2, 0], [0.4, 1.4, 2], [3, 0.4, 4], [-1.4, 2.6, 1]] as const) mark('dirt', v(x, 0, z), upwards, 2.6, 2.2, turn);
    mark('cracks', v(0.9, 0.001, 1.7), upwards, 2.4, 2.4, 1);
    for (const [i, x] of [-3.75, -1.25, 1.25, 3.75].entries()) {
      mark(i % 2 ? 'rust' : 'grime', v(x - 0.5, 1.62, -D), toFront, 0.7, 0.55);
      mark('grime-short', v(x + 0.4, 1.62, -D), toFront, 0.8, 0.55);
      mark('damp', v(x + 0.9, 3.4, -D), toFront, 1.6, 1.1);
    }
    for (let i = 0; i < 6; i++) {
      const x = -4.1 + i * 1.6;
      if (Math.abs(x + 2) > 1) mark('splash', v(x, 0.35, D - 0.012), toBack, 1.6, 0.7);
      if (i < 4) {
        mark('splash', v(-W + 0.012, 0.3, -2.6 + i * 1.6), toRight, 1.6, 0.6);
        mark('splash', v(W - 0.012, 0.3, -2.6 + i * 1.6), toLeft, 1.6, 0.6);
      }
    }
    mark('flaked', v(0.6, 0.9, D - 0.012), toBack, 0.9, 0.8);
    mark('flaked', v(3.4, 0.7, D - 0.012), toBack, 0.7, 0.6);
    mark('flaked', v(W - 0.012, 1.0, -1.1), toLeft, 0.9, 0.7);
    mark('flaked', v(-W + 0.012, 0.8, -1.5), toRight, 0.8, 0.7);
    mark('cracks', v(3.2, 2.5, D), toBack, 1.7, 1.5);
    mark('crack', v(W, 2.6, -0.6), toLeft, 1.4, 1.4);
    mark('grime', v(W, 3.1, 0.6), toLeft, 2.4, 1.6);
    mark('grime', v(1.2, 3.2, D), toBack, 2.6, 1.5);
    mark('damp', v(-W, 3.2, -1.6), toRight, 2, 1.7);
    mark('grime', v(-W, 3.2, 1.3), toRight, 2.2, 1.5);
    scene.add(new Decals(pictures.decals, marks));

    // Bare bulbs. The room is dark but for them and a trace of night from the windows.
    const night = new HemisphereLight(0x8a96ad, 0x46443f, 0.35);
    const lit = new MeshBasicMaterial({ color: 0xffefd0 });
    const puff = glow();
    const bulbs = LAMPS.map((at, i) => {
      const light = new PointLight(0xffd9ab, 1, 16, 1.7);
      light.position.set(at.x, at.y - 0.67, at.z);
      light.castShadow = i < 2; // each needs six more views of the room
      light.shadow.mapSize.set(512, 512);
      light.shadow.camera.near = 0.15;
      light.shadow.normalBias = 0.03;
      light.shadow.radius = 3;
      const lamp = props.one('bulb-lamp', { ...xyz(at) });
      lamp.traverse((part) => (part.castShadow = false));
      (lamp.getObjectByName('bulb') as Mesh).material = lit;
      const halo = new Sprite(new SpriteMaterial({ map: puff, color: 0xffc98a, blending: AdditiveBlending, depthWrite: false, opacity: 0.4 }));
      halo.position.copy(light.position);
      halo.scale.setScalar(0.9);
      scene.add(light, lamp, halo);
      return { light, halo };
    });
    scene.add(night);
    const settings = { bulbs: 1, flicker: true, hum: 0.3 };

    const obstacles = [
      { minX: -9, maxX: -W + 0.4, minZ: 0.1, maxZ: 2.1 }, { minX: W - 0.85, maxX: 9, minZ: 0.95, maxZ: 2.45 }, { minX: 2.85, maxX: 9, minZ: -9, maxZ: -2.25 },
      { minX: 1.2, maxX: 2.45, minZ: 2.75, maxZ: 9 }, { minX: -9, maxX: 9, minZ: -9, maxZ: back + 0.12 },
      ...PUMPS.map((x) => ({ minX: x - 0.87, maxX: x + 1.2, minZ: -1.75, maxZ: -1.05 })),
      { minX: -9, maxX: -W, minZ: -9, maxZ: 9 }, { minX: W, maxX: 9, minZ: -9, maxZ: 9 }, { minX: -9, maxX: 9, minZ: D, maxZ: 9 },
    ];
    // Each pump hums at its own pitch
    const sounds = new SoundPlayer(camera);
    const recording = await sounds.load('assets/sounds/sfx/sfx100v2_loop_machine_01.ogg');
    const hums = PUMPS.map((x, i) => new LineSound(sounds, recording, {
      points: [{ x: x - 0.3, y: 0.52, z: -1.4, share: 1 }], spacing: 100, rate: i ? 1.06 : 0.96, blend: 0.1, fullVolumeWithin: 1.2, silentBeyond: 18,
    }));
    const player = new FirstPersonController(camera, renderer.domElement, { heightAt: () => 0 }, { limit: 6, obstacles: boxObstacles(obstacles) });
    const walk = new WalkMode(ctx, player, () => 'Machine room');
    const look = (at: Vector3, target: Vector3) => {
      walk.stop();
      camera.position.copy(at);
      controls.target.copy(target);
      controls.update();
    };
    const views = {
      room: () => look(v(4.3, 1.75, 3.1), v(-1.6, 1.2, -1.2)),
      pumps: () => look(v(-0.6, 1.5, 0.9), v(0.9, 0.9, -1.4)),
      switches: () => look(v(-2.6, 1.6, 2.2), v(-5, 1.35, 0.9)),
      desk: () => look(v(2.2, 1.6, 0.1), v(4.7, 0.8, 1.9)),
      walk: () => walk.start(-2, 2.6, v(0, 1.3, -1.4)),
    };
    controls.minDistance = 0.3;
    camera.near = 0.05;
    camera.updateProjectionMatrix();
    for (const [name, label] of [['room', 'View: the room'], ['pumps', 'View: pumps'], ['switches', 'View: switchboard'], ['desk', 'View: desk'], ['walk', 'Walk around']] as const) gui.add(views, name).name(label);
    gui.add(settings, 'bulbs', 0, 2);
    gui.add(settings, 'flicker');
    gui.add(night, 'intensity', 0, 2).name('light without bulbs');
    gui.add(settings, 'hum', 0, 1).name('machine hum');
    views.room();

    let time = 0;
    const ears = new Vector3();
    return {
      update(delta) {
        time += delta;
        walk.update(delta);
        camera.getWorldPosition(ears);
        for (const hum of hums) {
          hum.volume = settings.hum;
          hum.update(ears);
        }
        for (const [i, { light, halo }] of bulbs.entries()) {
          // The last one has a bad contact
          const bad = settings.flicker && i === 2 && Math.sin(time * 1.3) + Math.sin(time * 3.7) > 1.45 ? 0.35 + 0.5 * Math.abs(Math.sin(time * 41)) : 1;
          light.intensity = (i === 2 ? 8 : 15) * settings.bulbs * bad;
          halo.material.opacity = Math.min(0.4 * settings.bulbs * bad, 1);
        }
        lit.color.set(0xffefd0).multiplyScalar(Math.min(settings.bulbs * 1.5, 1));
      },
      dispose() {
        walk.dispose();
        for (const hum of hums) hum.dispose();
        sounds.dispose();
        props.dispose();
        finishes.dispose();
      },
    };
  },
});

function xyz({ x, y, z }: Vector3) {
  return { x, y, z };
}
