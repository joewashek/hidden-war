import { BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, SphereGeometry, Vector3, type Material, type Object3D } from 'three';
import { disposeObject } from '@lib/disposeObject';
import { block } from '@lib/models/block';
import { pipeRun } from '@lib/models/pipeRun';
import { Props, type PropSpot } from '@lib/models/Props';
import { Decals, type Decal, type DecalKind } from '@lib/render/Decals';
import type { HeightField } from '@lib/terrain/HeightField';
import { tileFbm } from '@lib/textures/proceduralTexture';
import { facade, joined, PILLAR, SKIN, steelLeaf } from '../../game/places/building';
import { createSign } from '../../game/places/signs';
import { Finishes } from '../../game/places/textures';
import { chainLink } from './textures';

// The night corner with photo surfaces and props. Documented: grey concrete, Functionalist, steel basement doors, a fence,
// barbed wire and a gate. Everything else, such as bays, windows, signs, crates and where things stand, is invented.
const BAY = 4;
const DOOR_X = -6;
const HEIGHT = 11.5;
const [FRONT, SIDE] = [24, 16];
const FENCE_Z = 15;
const GATE = { x: -6, half: 2.05 };

export const CRATES: readonly PropSpot[] = [
  { x: -8.75, y: 0, z: 0.78, turn: 0.06 }, { x: -9.72, y: 0, z: 0.8, turn: -0.05 }, { x: -9.05, y: 0.54, z: 0.8, turn: 0.22 },
];

export interface PhotoCorner {
  root: Group;
  /** For the snow on the ground. */
  ground: Material;
  doorLeaf: Object3D;
  /** The lit bulb of the lamp. */
  bulb: Object3D;
  dispose(): void;
}

/** Snow blown up against a wall that runs along x at z = 0, facing +z. */
function drift(from: number, to: number, seed: number): BufferGeometry {
  const [steps, rows] = [Math.ceil((to - from) / 0.35), 7];
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const x = from + ((to - from) * i) / steps;
    const roll = tileFbm((x + 40) / 80, seed * 0.13, 22, 3, 17);
    const ends = Math.min((x - from) / 0.9, (to - x) / 0.9, 1);
    const tall = (0.12 + roll * 0.55) * Math.max(ends, 0);
    const deep = 0.5 + roll * 1.3;
    for (let k = 0; k <= rows; k++) {
      const t = k / rows;
      position.push(x, tall * (1 - t) ** 1.7 * (1 + 0.25 * Math.sin(t * 6)) - (k === rows ? 0.04 : 0), t * deep + 0.1);
      uv.push(x, t * deep);
      if (i < steps && k < rows) {
        const a = i * (rows + 1) + k;
        index.push(a, a + 1, a + rows + 1, a + 1, a + rows + 2, a + rows + 1);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** The marks that weather leaves on a wall facing +z, whose bays start at x = `from`. */
function weathered(from: number, bays: number, doorBay: number | undefined): Decal[] {
  const out = new Vector3(0, 0, 1);
  const list: Decal[] = [];
  const put = (kind: DecalKind, x: number, y: number, z: number, width: number, height: number, mirrored = false) =>
    list.push({ kind, at: new Vector3(x, y, z), normal: out, width, height, mirrored });
  for (let i = 0; i < bays; i++) {
    const middle = from + (i + 0.5) * BAY;
    const flip = i % 2 === 1;
    [1.5, 5, 8.3].forEach((sill, floor) => {
      if (floor === 0 && i === doorBay) return;
      // Water runs off both ends of a sill
      const long = floor === 0 ? 0.85 : 1.05 + ((i * 7 + floor * 3) % 5) * 0.12;
      put((i + floor) % 3 === 0 ? 'rust' : 'grime', middle - 1.1, sill - 0.09 - long / 2, SKIN, 0.75, long, flip);
      put((i + floor) % 3 === 1 ? 'grime-short' : 'grime', middle + 1.05, sill - 0.09 - long / 2, SKIN, 0.8, long, !flip);
    });
    put('grime', middle + (flip ? 0.6 : -0.5), HEIGHT - 0.35, SKIN, 2.4, 0.7, flip);
    if (i % 2 === 0) put('cracks', middle + 1.0, 4.35, SKIN + 0.001, 1.5, 1.3, i % 4 === 0);
    if (i % 3 === 1) put('damp', middle - 0.9, 3.0 + (i % 2), SKIN + 0.001, 1.5, 1.7);
  }
  for (let i = 0; i <= bays; i++) {
    const at = Math.min(Math.max(i * BAY, 0.35), bays * BAY - 0.35) + from;
    put('grime', at, HEIGHT - 1.1, PILLAR, 0.68, 2.2, i % 2 === 0);
    put('splash', at, 0.6, PILLAR, 0.7, 1.2, i % 2 === 1);
    if (i % 2 === 1) put('flaked', at - 0.05, 1.9 + (i % 3) * 0.6, PILLAR + 0.001, 0.5, 0.5);
    if (i % 3 === 0) put('crack', at, 2.7, PILLAR + 0.001, 0.62, 0.8, i % 2 === 0);
  }
  return list;
}

/** `drums` are x, y, z. `lamp` is where the light is. */
export async function createPhotoCorner(field: HeightField, drums: readonly (readonly [number, number, number])[], lamp: Vector3): Promise<PhotoCorner> {
  const snow = { value: 0.9 };
  const finishes = await Finishes.load(snow);
  const { pictures } = finishes;
  const props = await Props.load(['crate', 'drum', 'yard-gate', 'fence-post', 'wall-lamp', 'pipes'].map((name) => `assets/models/${name}.glb`), { detail: pictures.detail, snow });
  const root = new Group();

  const materials = {
    wall: finishes.of('concrete-boards'), plinth: finishes.of('concrete-dirty'),
    frame: finishes.of('metal-painted', { tint: 0x8d9696 }), glass: finishes.of('ice', { tint: 0x3a4149, shine: 0.9, bare: true, patches: 0.6 }),
  };
  const shape = { height: HEIGHT, bay: BAY, sills: [1.5, 5, 8.3], window: { width: 2.5, height: 2.4 }, materials };
  const doorBay = Math.floor((FRONT + DOOR_X) / BAY);
  const front = facade({ ...shape, length: FRONT, door: { bay: doorBay, width: 2.1, height: 2.65 } });
  front.position.x = -FRONT;
  const side = facade({ ...shape, length: SIDE });
  side.rotation.y = Math.PI / 2;
  const sideMarks = new Decals(pictures.decals, weathered(0, SIDE / BAY, undefined));
  sideMarks.rotation.y = Math.PI / 2;
  const roof = joined([block([-FRONT, 0.5], [HEIGHT + 0.5, HEIGHT + 0.62], [-SIDE, 0.5])], finishes.of('snow', { bare: true }));
  root.add(front, side, sideMarks, roof);

  // The door, with a step and a canopy
  const steel = { plate: finishes.of('metal-painted', { tint: 0xcdbfce }), band: finishes.of('metal-rusty', { tint: 0xc9cfcf }) };
  const [fixedLeaf, doorLeaf] = ([1, -1] as const).map((way) => {
    const leaf = steelLeaf(1.04, 2.48, way, steel);
    leaf.position.set(DOOR_X - way * 1.05, 0.15, 0.07);
    return leaf;
  }) as [Group, Group];
  const dark = joined([block([DOOR_X - 1.05, DOOR_X + 1.05], [0, 2.65], [0, 0.02])], new MeshBasicMaterial({ color: 0x020202 }));
  const stone = joined([
    block([DOOR_X - 1.3, DOOR_X - 1.05], [0, 2.75], [0, 0.32]), block([DOOR_X + 1.05, DOOR_X + 1.3], [0, 2.75], [0, 0.32]),
    block([DOOR_X - 1.45, DOOR_X + 1.45], [2.68, 2.86], [0, 1]), block([DOOR_X - 1.5, DOOR_X + 1.5], [0, 0.15], [0, 1.5]),
  ], materials.plinth);
  root.add(fixedLeaf, doorLeaf, dark, stone);

  // Loose things
  const lampModel = props.one('wall-lamp', { x: lamp.x, y: lamp.y + 0.28, z: lamp.z - 0.85 });
  const bulb = lampModel.getObjectByName('bulb') as Mesh;
  const glowing = new MeshBasicMaterial({ color: 0xffefd0, fog: false });
  bulb.material = glowing;
  bulb.position.y -= 0.07; // low enough to be seen under the shade
  bulb.scale.setScalar(1.25);
  lampModel.traverse((part) => (part.castShadow = false)); // the light is inside it
  root.add(lampModel, props.many('crate', CRATES), props.many('drum', drums.map(([x, y, z], i) => ({ x, y, z, turn: i * 1.7 }))));
  const downpipe = pipeRun([new Vector3(-1.15, 0.05, 0.42), new Vector3(-1.15, HEIGHT, 0.42)]);
  const brackets = [1, 3.4, 6.6, 9.8].map((y) => ({ x: -1.15, y, z: 0.42, facing: downpipe.straight[0]!.facing }));
  root.add(props.many('straight', downpipe.straight), props.many('flange', [...downpipe.flange, ...brackets]));
  for (const [name, x, y, z] of [['high-voltage', DOOR_X - 2, 1.9, PILLAR], ['no-entry-german', GATE.x + 1.0, 1.5, FENCE_Z + 0.04]] as const) {
    const sign = createSign(name);
    sign.position.set(x, y + (z > 1 ? field.heightAt(x, z) : 0), z);
    if (z > 1) sign.rotation.set(0, Math.PI, 0.03); // seen from inside; it hangs a little crooked
    root.add(sign);
  }

  // Snow against the walls
  const bank = finishes.of('snow', { bare: true, patches: 0.1 });
  const caps = drums.map(([x, y, z], i) => new SphereGeometry(0.27, 14, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.32 + (i % 3) * 0.08, 1).rotateY(i).translate(x, y + 0.86, z));
  root.add(joined(caps, bank));
  const heaps = joined([drift(-FRONT, DOOR_X - 1.5, 1), drift(DOOR_X + 1.5, 1.2, 2)], bank);
  const sideHeap = joined([drift(-1.2, SIDE, 3)], bank);
  sideHeap.rotation.y = Math.PI / 2;
  root.add(heaps, sideHeap);

  // Stains
  const out = new Vector3(0, 0, 1);
  const up = new Vector3(0, 1, 0);
  root.add(new Decals(pictures.decals, [
    ...weathered(-FRONT, FRONT / BAY, doorBay),
    { kind: 'grime', at: new Vector3(DOOR_X, 2.77, 1), normal: out, width: 2.8, height: 0.18 },
    { kind: 'damp', at: new Vector3(DOOR_X - 1.6, 2.2, SKIN), normal: out, width: 1.2, height: 1.6 },
    { kind: 'rust', at: new Vector3(DOOR_X - 1.18, 2.1, 0.32), normal: out, width: 0.24, height: 1.2 },
    { kind: 'dirt', at: new Vector3(DOOR_X + 0.2, 0.15, 0.8), normal: up, width: 2.4, height: 1.2 },
    { kind: 'soot', at: new Vector3(lamp.x, 3.95, PILLAR), normal: out, width: 0.6, height: 0.9 },
  ]));

  // Fence with a gate in it
  const posts: number[] = [];
  for (let x = -24; x <= 18; x += 3) if (Math.abs(x - GATE.x) > GATE.half) posts.push(x);
  const ground = (x: number) => field.heightAt(x, FENCE_Z);
  const gateY = Math.max(ground(GATE.x - 1.9), ground(GATE.x + 1.9), ground(GATE.x)) + 0.02;
  root.add(props.many('fence-post', posts.map((x) => ({ x, y: ground(x), z: FENCE_Z, turn: Math.PI }))));
  root.add(props.one('yard-gate', { x: GATE.x, y: gateY, z: FENCE_Z }));
  const net: BufferGeometry[] = [];
  const wire: BufferGeometry[] = [];
  const ends = [...posts, GATE.x - GATE.half, GATE.x + GATE.half].sort((a, b) => a - b);
  for (const [i, a] of ends.slice(0, -1).entries()) {
    const b = ends[i + 1]!;
    if (a < GATE.x && b > GATE.x) continue;
    const slope = Math.atan2(ground(b) - ground(a), b - a);
    const place = (piece: BufferGeometry) => piece.rotateZ(slope).translate((a + b) / 2, (ground(a) + ground(b)) / 2, FENCE_Z);
    const panel = new PlaneGeometry(b - a, 2.1);
    const uv = panel.getAttribute('uv');
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * (b - a) * 2, uv.getY(k) * 4.2);
    net.push(place(panel.translate(0, 1.12, 0)));
    for (const [y, z] of [[0.1, 0], [1.15, 0.01], [2.18, 0], [2.42, 0.01], [2.55, 0.12], [2.73, 0.3]] as const) {
      const half = (b - a) / 2;
      wire.push(place(block([-half, half], [y - 0.005, y + 0.005], [z - 0.005, z + 0.005])));
      if (y > 2.2) {
        for (let x = -half + 0.15; x < half; x += 0.3) wire.push(place(block([-0.006, 0.006], [-0.028, 0.028], [-0.004, 0.004]).rotateZ(0.6).translate(x, y, z)));
      }
    }
  }
  const link = chainLink();
  const netting = new MeshLambertMaterial({ map: link, alphaTest: 0.4, side: DoubleSide });
  root.add(joined(net, netting), joined(wire, finishes.of('metal-rusty', { tint: 0x9aa0a4 })));

  return {
    root, doorLeaf, bulb,
    ground: finishes.of('snow', { bare: true, patches: 0.16, size: 4 }),
    dispose() {
      disposeObject(root);
      props.dispose();
      finishes.dispose();
      netting.dispose();
      glowing.dispose();
    },
  };
}
