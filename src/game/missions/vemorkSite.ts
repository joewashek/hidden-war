import {
  BoxGeometry, CylinderGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, PointLight, Quaternion, SphereGeometry,
  SpotLight, Vector3, type BufferGeometry, type Material, type Object3D, type Texture,
} from 'three';
import { Breakable } from '@lib/damage/Breakable';
import { disposeObject } from '@lib/disposeObject';
import { Floodlights } from '@lib/effects/Floodlights';
import { block } from '@lib/models/block';
import type { NavPoint } from '@lib/navigation/NavGrid';
import type { BoxObstacle } from '@lib/player/boxObstacles';
import type { Ground } from '@lib/player/CharacterMotor';
import type { Surface } from '../gunfire/surfaces';
import { joined } from '../places/building';
import {
  area, CEILING, CELLS, CHARGE, COVER, DOOR, FACTORY, FENCE_HIGH, FLOOR, GATE, HALF, HOUSES, line, ROOM, spot, TUNNEL, WALL, WINDOW, type Barrier,
} from './vemorkLayout';

// The plant in plain blocks, to find out whether the mission is fun before anything is made to look good. Sizes across come
// from the site plan; the heights are judged by eye from the photos in docs/missions/vemork.md.
const HIGH = { factory: 578, tower: 581, station: 574, annex: 563, guardhouse: 3, house: 6, gas: 555, tanks: 553 }; // the large ones above the sea
const TUNNEL_HIGH = 1.35;
const DOOR_HIGH = 2.1;
const LAMP = 0xffd3a0;

export interface Site {
  root: Group;
  /** What bullets hit. */
  solid: Map<Object3D, Surface>;
  /** For `lightLevel`. */
  lights: (SpotLight | PointLight)[];
  floodlights: Floodlights;
  cells: Breakable[];
  /** 0 is shut, 1 is wide open. */
  open(barrier: Barrier, share: number): void;
  /** Whether the chain on the gate is still whole. */
  chain(whole: boolean): void;
  /** The bulb in the cell room. */
  bulb(on: boolean): void;
  dispose(): void;
}

/** `ground` is what people stand on, and `cell` the model of a heavy water cell. */
export function createSite(ground: Ground, railway: readonly NavPoint[], cell: Object3D, glow: Texture): Site {
  const root = new Group();
  const solid: Site['solid'] = new Map();
  const grey = (color: number) => new MeshLambertMaterial({ color });
  const paint = { concrete: grey(0xc4c8cc), stone: grey(0xa8a39a), wood: grey(0x94806a), metal: grey(0x747b82), roof: grey(0xb9c0c8), room: grey(0xa9a797) };
  const made = (parts: BufferGeometry[], material: Material, surface: Surface, to: Group = root) => {
    const mesh = joined(parts, material);
    solid.set(mesh, surface);
    to.add(mesh);
    return mesh;
  };
  const lowest = ({ minX, maxX, minZ, maxZ }: BoxObstacle) => Math.min(...[minX, maxX].flatMap((x) => [minZ, maxZ].map((z) => ground.heightAt(x, z)))) - 1;
  const tower = (where: BoxObstacle, top: number) => block([where.minX, where.maxX], [lowest(where), top], [where.minZ, where.maxZ]);
  const between = (from: Vector3, to: Vector3, width: number, height: number) => {
    const along = new Vector3().subVectors(to, from);
    const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), along.clone().normalize());
    return new BoxGeometry(width, height, along.length()).applyMatrix4(new Matrix4().compose(from.clone().lerp(to, 0.5), turn, new Vector3(1, 1, 1)));
  };
  const on = ({ x, z }: NavPoint, up = 0) => new Vector3(x, ground.heightAt(x, z) + up, z);

  // The factory, with the room and the tunnel left out
  const { minX, maxX, minZ, maxZ } = ROOM;
  const [far, out] = [maxX + WALL, minZ - WALL];
  const { door, tunnel, gate } = HALF;
  const deep = FLOOR - 4;
  const mouth = ground.heightAt(TUNNEL.x, TUNNEL.z);
  made([
    block([FACTORY.minX, minX], [deep, HIGH.factory], [out, FACTORY.maxZ]),
    block([minX, far], [CEILING, HIGH.factory], [out, maxZ]),
    block([minX, TUNNEL.x - tunnel], [deep, HIGH.factory], [maxZ, FACTORY.maxZ]), block([TUNNEL.x + tunnel, far], [deep, HIGH.factory], [maxZ, FACTORY.maxZ]),
    block([TUNNEL.x - tunnel, TUNNEL.x + tunnel], [mouth + TUNNEL_HIGH, HIGH.factory], [maxZ, FACTORY.maxZ]),
    block([TUNNEL.x - tunnel, TUNNEL.x + tunnel], [FLOOR + TUNNEL_HIGH, mouth + TUNNEL_HIGH + 0.1], [maxZ, maxZ + 0.2]),
    tower(area('East tower'), HIGH.tower), tower(area('West tower'), HIGH.tower),
  ], paint.concrete, 'concrete');
  made([
    // Walls around the openings
    block([minX, WINDOW.x - door], [deep, CEILING], [out, minZ]), block([WINDOW.x + door, far], [deep, CEILING], [out, minZ]),
    block([WINDOW.x - door, WINDOW.x + door], [FLOOR + DOOR_HIGH, CEILING], [out, minZ]),
    block([maxX, far], [deep, CEILING], [minZ, DOOR.z - door]), block([maxX, far], [deep, CEILING], [DOOR.z + door, maxZ]),
    block([maxX, far], [FLOOR + DOOR_HIGH, CEILING], [DOOR.z - door, DOOR.z + door]),
    // Floor of the room, and floor and roof of the tunnel
    block([minX, far], [FLOOR - 0.4, FLOOR], [out, maxZ]),
    between(new Vector3(TUNNEL.x, FLOOR - 0.1, maxZ), new Vector3(TUNNEL.x, mouth - 0.1, TUNNEL.z), tunnel * 2, 0.2),
    between(new Vector3(TUNNEL.x, FLOOR + TUNNEL_HIGH + 0.1, maxZ), new Vector3(TUNNEL.x, mouth + TUNNEL_HIGH + 0.1, TUNNEL.z), tunnel * 2, 0.2),
  ], paint.room, 'concrete');

  // The other buildings
  made([tower(area('Power station'), HIGH.station), tower(area('Annex with the railway door'), HIGH.annex)], paint.stone, 'concrete');
  made([tower(area('Gas cleaning'), HIGH.gas)], paint.concrete, 'concrete');
  const tanks = area('Gas tanks');
  const tankFoot = lowest(tanks);
  made([new CylinderGeometry(8, 8, HIGH.tanks - tankFoot, 24).translate((tanks.minX + tanks.maxX) / 2, (HIGH.tanks + tankFoot) / 2, (tanks.minZ + tanks.maxZ) / 2)], paint.metal, 'metal');
  const guardhouse = area('Guardhouse');
  const guardhouseTop = ground.heightAt(guardhouse.minX, guardhouse.maxZ) + HIGH.guardhouse;
  made([tower(guardhouse, guardhouseTop), ...HOUSES.map((house) => tower(house, ground.heightAt(house.minX, house.minZ) + HIGH.house))], paint.wood, 'wood');
  made([guardhouse, ...HOUSES].map((house, i) => {
    const top = i === 0 ? guardhouseTop : ground.heightAt(house.minX, house.minZ) + HIGH.house;
    return block([house.minX - 0.4, house.maxX + 0.4], [top, top + 0.3], [house.minZ - 0.4, house.maxZ + 0.4]);
  }), paint.roof, 'snow');
  const pipes = area('Pipes');
  made(Array.from({ length: 11 }, (_, i) => {
    const x = pipes.minX + 2 + i * ((pipes.maxX - pipes.minX - 4) / 10);
    return between(on({ x, z: pipes.minZ }, 1.2), on({ x, z: pipes.maxZ }, 1.2), 1.7, 1.7);
  }), paint.metal, 'metal');
  made(COVER.map(([x, z, wide, long, high]) => {
    const y = ground.heightAt(x, z);
    return block([x - wide / 2, x + wide / 2], [y - 1, y + high], [z - long / 2, z + long / 2]);
  }), paint.wood, 'wood');

  // Bridge
  const [north, south] = line('Bridge') as [NavPoint, NavPoint];
  const [from, to] = [on(north, 0.1), on(south, 0.1)];
  const rails = [-1.7, 1.7].map((x) => between(from.clone().setX(from.x + x).setY(from.y + 1.1), to.clone().setX(to.x + x).setY(to.y + 1.1), 0.08, 0.08));
  const posts = [from, to].flatMap((end) => [-2, 2].map((x) => block([end.x + x - 0.25, end.x + x + 0.25], [end.y - 2, end.y + 9], [end.z - 0.25, end.z + 0.25])));
  made([between(from, to, 3.4, 0.3), ...rails, ...posts], paint.metal, 'metal');

  // Railway
  const track = [...line('Railway in the yard').slice(1).reverse(), ...railway];
  const steel: BufferGeometry[] = [];
  const ties: Matrix4[] = [];
  for (let i = 1; i < track.length; i++) {
    const [a, b] = [on(track[i - 1]!, 0.12), on(track[i]!, 0.12)];
    const along = new Vector3().subVectors(b, a);
    const side = new Vector3(-along.z, 0, along.x).setLength(0.72);
    for (const way of [-1, 1]) steel.push(between(a.clone().addScaledVector(side, way), b.clone().addScaledVector(side, way), 0.07, 0.12));
    const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), along.clone().normalize());
    const count = Math.round(along.length() / 1.2);
    for (let k = 0; k < count; k++) {
      const at = on({ x: a.x + (along.x * k) / count, z: a.z + (along.z * k) / count }, 0.02);
      ties.push(new Matrix4().compose(at, turn, new Vector3(1, 1, 1)));
    }
  }
  const sleepers = new InstancedMesh(new BoxGeometry(2.4, 0.1, 0.24), paint.wood, ties.length);
  ties.forEach((tie, i) => sleepers.setMatrixAt(i, tie));
  sleepers.receiveShadow = true;
  const railMesh = joined(steel, paint.metal);
  railMesh.castShadow = false;
  root.add(railMesh, sleepers);

  // Fence: posts and wires, open where the gates are
  const wire: BufferGeometry[] = [];
  const fence = line('Fence');
  for (let i = 1; i < fence.length; i++) {
    const [a, b] = [fence[i - 1]!, fence[i]!];
    const parts = a.x === GATE.x && b.x === GATE.x ? [[a, { x: a.x, z: GATE.z - gate }], [{ x: a.x, z: GATE.z + gate }, b]] as const : [[a, b]] as const;
    for (const [start, end] of parts) {
      const spans = Math.max(Math.round(Math.hypot(end.x - start.x, end.z - start.z) / 3), 1);
      const post = (k: number) => on({ x: start.x + ((end.x - start.x) * k) / spans, z: start.z + ((end.z - start.z) * k) / spans });
      for (let k = 0; k <= spans; k++) {
        const { x, y, z } = post(k);
        wire.push(block([x - 0.05, x + 0.05], [y - 0.5, y + FENCE_HIGH], [z - 0.05, z + 0.05]));
        if (k === spans) continue;
        for (let up = 0.3; up <= FENCE_HIGH; up += 0.35) wire.push(between(post(k).setY(y + up), post(k + 1).setY(post(k + 1).y + up), 0.02, 0.02));
      }
    }
  }
  made(wire, paint.metal, 'metal').castShadow = false; // thin lines make poor shadows, and there are many

  // What opens. Each leaf hangs from its hinge and reaches along +x before it is turned into place
  const swing: Record<Barrier, { hinge: Group; shut: number; open: number }[]> = { gate: [], window: [], door: [] };
  const hang = (barrier: Barrier, at: Vector3, shut: number, open: number, parts: BufferGeometry[], material: Material, surface: Surface) => {
    const hinge = new Group();
    hinge.position.copy(at);
    hinge.rotation.y = shut;
    made(parts, material, surface, hinge);
    root.add(hinge);
    swing[barrier].push({ hinge, shut, open });
  };
  const bars = (): BufferGeometry[] => [
    ...[0.12, 1.1, 2.1].map((y) => block([0, gate - 0.06], [y, y + 0.06], [-0.03, 0.03])),
    ...Array.from({ length: 9 }, (_, i) => block([i * 0.21, i * 0.21 + 0.04], [0.1, 2.15], [-0.02, 0.02])),
  ];
  hang('gate', on({ x: GATE.x, z: GATE.z - gate }), -Math.PI / 2, -Math.PI, bars(), paint.metal, 'metal');
  hang('gate', on({ x: GATE.x, z: GATE.z + gate }), Math.PI / 2, Math.PI, bars(), paint.metal, 'metal');
  const chain = new Mesh(new BoxGeometry(0.06, 0.05, 0.3), paint.metal);
  chain.position.copy(on(GATE, 1.34));
  root.add(chain);
  const leaf = () => [block([0, door * 2], [0, DOOR_HIGH], [-0.04, 0.04])];
  hang('window', new Vector3(WINDOW.x - door, FLOOR, minZ - 0.15), 0, -1.7, leaf(), paint.metal, 'metal');
  hang('door', new Vector3(maxX + 0.15, FLOOR, DOOR.z - door), -Math.PI / 2, 0.1, leaf(), paint.wood, 'wood');

  // The cells
  const inside = { heightAt: () => FLOOR };
  const cells = CELLS.map(({ x, z }) => {
    const one = Breakable.fromModel(cell.clone(), { ground: inside });
    one.position.set(x, FLOOR, z);
    root.add(one);
    return one;
  });

  // Lamps. The plant was dark that night, so these few are made up, for the player to read the place by and to avoid.
  const shining = new MeshBasicMaterial({ color: 0xffefd0, fog: false });
  const bulbs = new SphereGeometry(0.09, 10, 8);
  const bulbAt = (at: Vector3) => {
    const mesh = new Mesh(bulbs, shining);
    mesh.position.copy(at);
    root.add(mesh);
    return mesh;
  };
  const lights: Site['lights'] = [];
  const annex = area('Annex with the railway door');
  for (const [at, aim, casts] of [
    [new Vector3(guardhouse.maxX + 0.7, guardhouseTop - 0.3, -27.5), on({ x: guardhouse.maxX + 2, z: -27.5 }), true],
    [on({ x: annex.maxX + 0.7, z: 4 }, 4), on({ x: annex.maxX + 3, z: 4 }), true],
    [new Vector3(far + 0.7, FLOOR + 3.2, DOOR.z - 5), new Vector3(far + 2, FLOOR, DOOR.z - 5), true],
    [on(south, 4).add(new Vector3(4, 0, 0)), on({ x: south.x + 9, z: south.z }), false],
  ] as const) {
    const light = new SpotLight(LAMP, 60, 17, 1.1, 0.6, 2);
    light.position.copy(at);
    light.target.position.copy(aim);
    light.castShadow = casts;
    light.shadow.mapSize.set(1024, 1024);
    light.shadow.camera.near = 0.3;
    light.shadow.normalBias = 0.02;
    bulbAt(at);
    root.add(light, light.target);
    lights.push(light);
  }
  const inner = new PointLight(0xffd9ab, 26, 22, 1.7);
  inner.position.set(CHARGE.x - 3, CEILING - 0.6, CHARGE.z + 1.5);
  inner.castShadow = true; // or it would shine through the walls
  inner.shadow.autoUpdate = false;
  inner.shadow.needsUpdate = true;
  inner.shadow.mapSize.set(512, 512);
  inner.shadow.camera.near = 0.15;
  inner.shadow.normalBias = 0.03;
  const innerBulb = bulbAt(inner.position);
  root.add(inner);
  lights.push(inner);

  const high = [new Vector3(0, 12, 0), new Vector3(0, 10, 0), new Vector3(0, 9, 0)];
  const aims = [on({ x: 84, z: -8 }), on({ x: 0, z: -27 }), on({ x: 152, z: -10 })];
  const masts = [1, 2, 3].map((number, i) => on(spot(`Floodlight ${number}`)).add(high[i]!));
  const floodlights = new Floodlights(masts.map((at, i) => ({ from: at, to: aims[i]! })), glow);
  made(masts.map(({ x, y, z }, i) => block([x - 0.12, x + 0.12], [y - high[i]!.y - 1, y - 0.3], [z + 0.3, z + 0.54])), paint.metal, 'metal');
  root.add(floodlights);
  lights.push(...floodlights.lights);

  return {
    root, solid, lights, floodlights, cells,
    open(barrier, share) {
      for (const { hinge, shut, open } of swing[barrier]) hinge.rotation.y = shut + (open - shut) * share;
      inner.shadow.needsUpdate = true;
    },
    chain(whole) {
      chain.visible = whole;
    },
    bulb(lit) {
      inner.intensity = lit ? 26 : 0; // hiding it would make every material rebuild
      innerBulb.visible = lit;
    },
    dispose() {
      disposeObject(root);
      for (const material of [...Object.values(paint), shining]) material.dispose();
    },
  };
}
