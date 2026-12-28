import {
  AdditiveBlending, Box3, Group, HemisphereLight, Mesh, MeshBasicMaterial, PointLight, SpotLight, Sprite, SpriteMaterial, Vector3,
  type BufferGeometry, type Object3D, type Texture,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Breakable } from '@lib/damage/Breakable';
import { disposeObject } from '@lib/disposeObject';
import { block } from '@lib/models/block';
import { pipeRun } from '@lib/models/pipeRun';
import { Props, type PropSpot } from '@lib/models/Props';
import type { BoxObstacle } from '@lib/player/boxObstacles';
import { Decals, type Decal, type DecalKind } from '@lib/render/Decals';
import { ChunkedTerrain } from '@lib/terrain/ChunkedTerrain';
import { HeightField } from '@lib/terrain/HeightField';
import { tileFbm } from '@lib/textures/proceduralTexture';
import { facade, joined, PILLAR, SKIN } from '../../game/places/building';
import { createSign } from '../../game/places/signs';
import { Finishes } from '../../game/places/textures';

// A made-up factory yard at the edge of a wood, for the proof scene. Nothing here is a reconstruction of Vemork.
// The front of the building runs along x at z = 0 and faces +z, towards the wood.
const [LEFT, RIGHT, DEEP, HIGH, BAY] = [-12, 12, 11, 7.5, 4];
/** The room behind the door. */
const ROOM = { left: -5.5, right: 4.5, back: -7, front: -0.3, high: 3.3 };
const HOLE = { width: 1.04, height: 2.08 };
const WINDOW = { x: 2, width: 1.2, from: 1.05, to: 2.45 };
const LAMP_COLOR = 0xffd3a0;
const LAMPS = [-8, 0, 8];
export const DOOR = new Vector3(-2, 1.45, -0.02);
/** Where the charge goes: against the middle cell. */
export const CHARGE = new Vector3(-0.6, 0.55, -6.2);
export const INSIDE = new Box3(new Vector3(ROOM.left, 0, ROOM.back), new Vector3(ROOM.right, ROOM.high - 0.05, ROOM.front));
/** What the smoke and dust of the blast come out of. */
export const OPENINGS = [
  { place: new Vector3(DOOR.x, 1.3, 0.3), out: new Vector3(0, 0, 1) }, { place: new Vector3(WINDOW.x, 1.8, 0.3), out: new Vector3(0, 0, 1) },
];
const CELLS = [-1.26, -0.84, -0.42, 0, 0.42, 0.84, 1.26];
const TRACK_Z = 9.5;
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** Level around the building and rising into the wood. */
function ground(): HeightField {
  const [size, spacing] = [241, 1];
  const samples = new Float32Array(size * size);
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const [x, z] = [col - 120, row - 120];
      const away = Math.max(z - 12.5, -DEEP - 3 - z, Math.abs(x) - 15, 0);
      const open = Math.min(away / 10, 1);
      samples[row * size + col] = (tileFbm(col / 240, row / 240, 9, 3, 5) - 0.42) * 3.4 * open + Math.max(z - 14, 0) * 0.045;
    }
  }
  return new HeightField({ samples, size, spacing });
}

export interface Yard {
  root: Group;
  field: HeightField;
  terrain: ChunkedTerrain;
  /** Walls and things that stop people and sight. The door is one of them until it is forced. */
  obstacles: BoxObstacle[];
  /** For `lightLevel`. */
  lights: (SpotLight | PointLight | HemisphereLight)[];
  /** What bullets hit, with what it is made of. */
  solid: Map<Object3D, 'concrete' | 'metal' | 'wood' | 'snow'>;
  cells: Breakable[];
  window: Breakable;
  /** 0 is shut, 1 is thrown wide open. */
  door(open: number): void;
  /** The bulb in the room. It goes out in the blast. */
  bulb(on: boolean): void;
  dispose(): void;
}

export async function createYard(puff: Texture, night: HemisphereLight): Promise<Yard> {
  const snow = { value: 0.9 };
  const finishes = await Finishes.load(snow);
  const { pictures } = finishes;
  const loader = new GLTFLoader();
  const load = async (name: string) => (await loader.loadAsync(`assets/models/${name}.glb`)).scene;
  const names = (list: string[]) => list.map((name) => `assets/models/${name}.glb`);
  const [outside, indoors, cellModel, windowModel, doorModel] = await Promise.all([
    Props.load(names(['crate', 'drum', 'wall-lamp', 'track']), { detail: pictures.detail, snow }),
    Props.load(names(['pump', 'pipes', 'switchboard', 'desk', 'bulb-lamp', 'crate']), { detail: pictures.detail }),
    load('cell'), load('factory-window'), load('plank-door'),
  ]);
  const root = new Group();
  const solid: Yard['solid'] = new Map();
  const made = (mesh: Mesh, kind: 'concrete' | 'metal' | 'wood' | 'snow') => {
    solid.set(mesh, kind);
    root.add(mesh);
    return mesh;
  };

  const field = ground();
  const terrain = new ChunkedTerrain(field, { material: finishes.of('snow', { bare: true, patches: 0.16, size: 4 }), chunkCells: 40, levels: [{ stride: 1, distance: 70 }, { stride: 2, distance: Infinity }] });
  terrain.children.forEach((chunk) => (chunk.receiveShadow = true));
  root.add(terrain);

  // The building
  const boards = finishes.of('concrete-boards');
  const front = facade({
    length: RIGHT - LEFT, height: HIGH, bay: BAY, sills: [1.5, 4.6], window: { width: 2.5, height: 2.2 },
    openings: [{ bay: 2, width: HOLE.width, from: 0, to: HOLE.height }, { bay: 3, width: WINDOW.width, from: WINDOW.from, to: WINDOW.to }],
    materials: { wall: boards, plinth: finishes.of('concrete-dirty'), frame: finishes.of('metal-painted', { tint: 0x8d9696 }), glass: finishes.of('ice', { tint: 0x3a4149, shine: 0.9, bare: true }) },
  });
  front.position.x = LEFT;
  front.traverse((part) => { if (part instanceof Mesh) solid.set(part, 'concrete'); });
  root.add(front);
  made(joined([
    block([LEFT, LEFT + 0.3], [0, HIGH], [-DEEP, -0.3]), block([RIGHT - 0.3, RIGHT], [0, HIGH], [-DEEP, -0.3]), block([LEFT, RIGHT], [0, HIGH], [-DEEP - 0.3, -DEEP]),
  ], boards), 'concrete');
  root.add(joined([block([LEFT - 0.1, RIGHT + 0.1], [HIGH + 0.5, HIGH + 0.62], [-DEEP - 0.3, 0.55])], finishes.of('snow', { bare: true })));

  // The room
  const { left, right, back, high } = ROOM;
  const [w, d] = [[left, right], [back, ROOM.front]] as const;
  made(joined([
    block([left - 0.25, left], [0, high], d), block([right, right + 0.25], [0, high], d), block([left - 0.25, right + 0.25], [0, high], [back - 0.25, back]),
  ], finishes.of('plaster', { tint: 0xd8d4c4, patches: 0.4, bare: true })), 'concrete');
  root.add(joined([
    block([left, left + 0.012], [0, 1.35], d), block([right - 0.012, right], [0, 1.35], d), block(w, [0, 1.35], [back, back + 0.012]),
  ], finishes.of('metal-painted', { tint: 0xd8cfd4, patches: 0.5, size: 1.7, bare: true })));
  const concrete: BufferGeometry[] = [block([left - 0.25, right + 0.25], [high, high + 0.2], [back - 0.25, ROOM.front])];
  for (const x of [left + 0.2, -0.6, right - 0.2]) concrete.push(block([x - 0.18, x + 0.18], [high - 0.3, high], d));
  made(joined(concrete, finishes.of('concrete-boards', { tint: 0xd8d6d0, bare: true })), 'concrete');
  made(joined([block(w, [-0.2, 0.015], [back, 0.1])], finishes.of('concrete-floor', { patches: 0.5, bare: true })), 'concrete');

  // The row of cells, with a pipe along the wall behind them
  const cells = CELLS.map((x) => {
    const cell = Breakable.fromModel(cellModel.clone(), { ground: { heightAt: () => 0.015 }, room: INSIDE });
    cell.position.set(CHARGE.x + x, 0.015, CHARGE.z - 0.16);
    root.add(cell);
    return cell;
  });
  const pipes = pipeRun([v(left, 2.5, back + 0.3), v(right, 2.5, back + 0.3)]);
  const riser = pipeRun([v(3.29, 0.94, -5.24), v(3.29, 2.5, -5.24), v(3.29, 2.5, back + 0.3)]);
  for (const kind of ['straight', 'elbow', 'flange'] as const) {
    const spots = [...pipes[kind], ...riser[kind]];
    if (spots.length > 0) root.add(indoors.many(kind, spots));
  }
  root.add(
    indoors.many('bracket', [-4.6, -2.6, -0.6, 1.4, 3.9].map((x) => ({ x, y: 2.5, z: back + 0.3 }))),
    indoors.many('pump', [{ x: 2.9, y: 0.015, z: -5.4 }]), indoors.many('switchboard', [{ x: left + 0.012, y: 0.015, z: -3.6, turn: Math.PI / 2 }]),
    indoors.many('desk', [{ x: right - 0.42, y: 0.015, z: -2.2, turn: -Math.PI / 2 }]), indoors.many('chair', [{ x: right - 1.05, y: 0.015, z: -2.3, turn: 1.9 }]),
    indoors.many('crate', [{ x: -4.7, y: 0.015, z: -0.9, turn: 0.1 }, { x: -4.72, y: 0.555, z: -0.92, turn: -0.15 }]),
  );
  const lampOnCeiling = indoors.one('bulb-lamp', { x: -0.6, y: high - 0.3, z: -3.2 });
  lampOnCeiling.traverse((part) => (part.castShadow = false));
  const glow = new MeshBasicMaterial({ color: 0xffefd0, fog: false });
  (lampOnCeiling.getObjectByName('bulb') as Mesh).material = glow;
  const inner = new PointLight(0xffd9ab, 1, 15, 1.7);
  inner.position.set(-0.6, high - 0.97, -3.2);
  inner.castShadow = true; // or it would shine through the walls
  inner.shadow.autoUpdate = false;
  inner.shadow.mapSize.set(512, 512);
  inner.shadow.camera.near = 0.15;
  inner.shadow.normalBias = 0.03;
  const halo = (at: Vector3, size: number, opacity: number) => {
    const sprite = new Sprite(new SpriteMaterial({ map: puff, color: LAMP_COLOR, blending: AdditiveBlending, depthWrite: false, fog: false, opacity }));
    sprite.position.copy(at);
    sprite.scale.setScalar(size);
    root.add(sprite);
    return sprite;
  };
  const innerHalo = halo(inner.position, 0.8, 0.4);
  root.add(lampOnCeiling, inner);

  // The door, which opens inwards, and a window for the blast to come out of
  const hinge = new Group();
  hinge.position.set(DOOR.x + 0.5, 0.01, DOOR.z - 0.06);
  const leaf = doorModel.getObjectByName('intact')!;
  leaf.position.set(-0.5, 0, 0);
  leaf.traverse((part) => {
    if (!(part instanceof Mesh)) return;
    part.castShadow = part.receiveShadow = true;
    solid.set(part, 'wood');
  });
  hinge.add(leaf);
  const window = Breakable.fromModel(windowModel, { ground: field });
  window.position.set(WINDOW.x, WINDOW.from, -0.05);
  root.add(hinge, window);

  // Lamps along the front
  const lights: Yard['lights'] = [night, inner];
  for (const x of LAMPS) {
    const light = new SpotLight(LAMP_COLOR, 60, 17, 1.1, 0.6, 2);
    light.position.set(x, 3.4, PILLAR + 0.95);
    light.target.position.set(x, 0, 3);
    light.castShadow = true;
    light.shadow.mapSize.set(1024, 1024);
    light.shadow.camera.near = 0.3;
    light.shadow.normalBias = 0.012;
    const lamp = outside.one('wall-lamp', { x, y: 3.7, z: PILLAR + 0.1 });
    lamp.traverse((part) => (part.castShadow = false));
    const bulb = lamp.getObjectByName('bulb') as Mesh;
    bulb.material = glow;
    bulb.position.y -= 0.07;
    halo(light.position.clone().setZ(PILLAR + 1.1), 2.4, 0.35);
    root.add(light, light.target, lamp);
    lights.push(light);
  }

  // Things in the yard, for cover
  const on = (x: number, z: number) => field.heightAt(x, z);
  const crates: PropSpot[] = [
    { x: -9.6, y: 0, z: 1.1, turn: 0.05 }, { x: -10.6, y: 0, z: 1.15, turn: -0.08 }, { x: -10, y: 0.54, z: 1.1, turn: 0.2 },
    { x: -5.4, y: 0, z: 6.2, turn: 0.5 }, { x: -4.5, y: 0, z: 5.9, turn: 0.42 }, { x: -5, y: 0.54, z: 6.05, turn: 0.6 },
    { x: 4.6, y: 0, z: 6.9, turn: -0.3 }, { x: 4.65, y: 0.54, z: 6.9, turn: -0.12 },
  ];
  const drums: PropSpot[] = [[5.2, 0.95], [5.85, 1.05], [5.5, 1.6], [-6.4, 5.4], [11.2, 7.2], [11.8, 7.5]].map(([x, z], i) => ({ x: x!, y: on(x!, z!), z: z!, turn: i * 1.7 }));
  const many = (kind: 'metal' | 'wood', group: Group) => {
    for (const mesh of group.children) solid.set(mesh, kind);
    root.add(group);
  };
  many('wood', outside.many('crate', crates));
  many('metal', outside.many('drum', drums));
  many('metal', outside.many('track', Array.from({ length: 16 }, (_, i) => ({ x: -24 + i * 3, y: -0.09, z: TRACK_Z }))));
  for (const [name, x, y, z] of [['high-voltage', DOOR.x - 1.15, 1.75, SKIN], ['no-entry-german', 4, 1.6, PILLAR]] as const) {
    const sign = createSign(name);
    sign.position.set(x, y, z);
    root.add(sign);
  }

  // Wear
  const marks: Decal[] = [];
  const mark = (kind: DecalKind, at: Vector3, normal: Vector3, width: number, height = width, mirrored = false) => marks.push({ kind, at, normal, width, height, mirrored });
  const [out, up, east, west] = [v(0, 0, 1), v(0, 1, 0), v(1, 0, 0), v(-1, 0, 0)];
  for (let i = 0; i < 6; i++) {
    const middle = LEFT + (i + 0.5) * BAY;
    const flip = i % 2 === 1;
    for (const sill of i === 2 || i === 3 ? [4.6] : [1.5, 4.6]) {
      mark(i % 3 ? 'grime' : 'rust', v(middle - 1.1, sill - 0.6, SKIN), out, 0.75, 1, flip);
      mark('grime-short', v(middle + 1.05, sill - 0.55, SKIN), out, 0.8, 0.9, !flip);
    }
    mark('grime', v(middle + (flip ? 0.6 : -0.5), HIGH - 0.35, SKIN), out, 2.4, 0.7, flip);
    if (flip) mark('cracks', v(middle + 0.6, 4.1, SKIN + 0.001), out, 1.3, 1.1);
    const pillar = Math.max(LEFT + i * BAY, LEFT + 0.35);
    mark('splash', v(pillar, 0.6, PILLAR), out, 0.7, 1.2, flip);
    mark('grime', v(pillar, HIGH - 1.1, PILLAR), out, 0.68, 2.2, flip);
  }
  for (const [x, z, turned] of [[-3.4, -2.2, 0], [0.8, -2.4, 2], [2.9, -3.9, 4], [-1.4, -4.6, 1]] as const) marks.push({ kind: 'dirt', at: v(x, 0.015, z), normal: up, width: 2.6, height: 2.2, turn: turned });
  mark('oil', v(2.4, 0.016, -4.8), up, 1.1, 0.9);
  mark('cracks', v(-2.6, 0.017, -3), up, 2.2);
  for (const x of [-4.2, 1.6, 3.4]) mark('grime', v(x, high - 0.7, back), out, 2, 1.4, x > 0);
  mark('damp', v(-3.2, 2.4, back), out, 1.8, 1.6);
  mark('flaked', v(2.2, 0.9, back + 0.012), out, 0.9, 0.8);
  mark('grime', v(left, high - 0.6, -2), east, 2.2, 1.4);
  mark('flaked', v(left + 0.012, 0.8, -1.9), east, 0.8, 0.7);
  mark('grime', v(right, high - 0.7, -4.4), west, 2.4, 1.6);
  mark('damp', v(right, 2.2, -2.4), west, 1.6, 1.4);
  root.add(new Decals(pictures.decals, marks));

  const doorBox: BoxObstacle = { minX: DOOR.x - 0.52, maxX: DOOR.x + 0.52, minZ: -0.2, maxZ: 0.05 };
  const shut = { ...doorBox };
  const wall = { minZ: -0.3, maxZ: SKIN };
  const around = (x: number, z: number, half: number, maxY: number): BoxObstacle => ({ minX: x - half, maxX: x + half, minZ: z - half, maxZ: z + half, maxY });
  const obstacles: BoxObstacle[] = [
    { minX: LEFT, maxX: left, minZ: -DEEP - 0.3, maxZ: PILLAR }, { minX: right, maxX: RIGHT, minZ: -DEEP - 0.3, maxZ: PILLAR }, { minX: LEFT, maxX: RIGHT, minZ: -DEEP - 0.3, maxZ: back },
    { minX: left, maxX: DOOR.x - HOLE.width / 2, ...wall }, { minX: DOOR.x + HOLE.width / 2, maxX: WINDOW.x - WINDOW.width / 2, ...wall },
    { minX: WINDOW.x - WINDOW.width / 2, maxX: WINDOW.x + WINDOW.width / 2, ...wall, maxY: WINDOW.from }, { minX: WINDOW.x + WINDOW.width / 2, maxX: right, ...wall },
    doorBox,
    { minX: CHARGE.x - 1.45, maxX: CHARGE.x + 1.45, minZ: back, maxZ: CHARGE.z - 0.02, maxY: 1.6 }, { minX: 2, maxX: right, minZ: back, maxZ: -5, maxY: 1 },
    { minX: right - 0.85, maxX: right, minZ: -2.95, maxZ: -1.45, maxY: 0.8 }, { minX: left, maxX: left + 0.4, minZ: -4.6, maxZ: -2.6, maxY: 2 }, around(-4.7, -0.9, 0.42, 1.1),
    ...crates.filter(({ y }) => y === 0).map(({ x, z }) => around(x, z, 0.42, x < -9 || x === -5.4 || x === 4.6 ? 1.08 : 0.8)),
    ...drums.map(({ x, y, z }) => around(x, z, 0.25, y + 0.9)),
  ];

  return {
    root, field, terrain, obstacles, lights, solid, cells, window,
    door(open) {
      hinge.rotation.y = -1.8 * open;
      Object.assign(doorBox, shut);
      if (open > 0) Object.assign(doorBox, { minX: Infinity, maxX: Infinity });
      inner.shadow.needsUpdate = true;
    },
    bulb(on) {
      inner.intensity = on ? 22 : 0; // hiding it would make every material rebuild
      innerHalo.material.opacity = on ? 0.4 : 0;
      (lampOnCeiling.getObjectByName('bulb') as Mesh).visible = on;
    },
    dispose() {
      terrain.dispose();
      disposeObject(root);
      outside.dispose();
      indoors.dispose();
      finishes.dispose();
      glow.dispose();
    },
  };
}
