import {
  CylinderGeometry, Group, Mesh, MeshLambertMaterial, MeshPhongMaterial, PlaneGeometry,
  type BufferGeometry, type Material, type Texture,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { box } from './geometry';
import * as textures from './textures';

// Documented: grey concrete, Functionalist, 99 x 40 m, locked steel basement doors.
// Everything else here (bays, windows, heights, door and lamp position) is invented.

export const BAY = 4;
export const DOOR_X = -6;
const DOOR_WIDTH = 2;
const HEIGHT = 11.5;
const FRONT = 24;
const SIDE = 16;

function mesh(parts: BufferGeometry[], material: Material): Mesh {
  const result = new Mesh(mergeGeometries(parts), material);
  parts.forEach((part) => part.dispose());
  result.castShadow = true;
  result.receiveShadow = true;
  return result;
}

/** One wall: x runs along it from 0, z points outwards. */
function facade(length: number, door: number | undefined, materials: Record<'concrete' | 'snow' | 'glass', Material>) {
  const concrete: BufferGeometry[] = [box(length, HEIGHT, 0.3, length / 2, HEIGHT / 2, -0.15)];
  const snow: BufferGeometry[] = [];
  const glass: BufferGeometry[] = [];

  for (let x = 0; x <= length; x += BAY) {
    const width = 0.7;
    concrete.push(box(width, HEIGHT, 0.35, Math.min(Math.max(x, width / 2), length - width / 2), HEIGHT / 2, 0.175));
  }
  concrete.push(box(length, 0.55, 0.5, length / 2, HEIGHT, 0.2)); // cornice
  snow.push(box(length, 0.14, 0.6, length / 2, HEIGHT + 0.34, 0.2));

  for (let bay = 0; bay < length / BAY; bay++) {
    const x = (bay + 0.5) * BAY;
    const hasDoor = door !== undefined && Math.abs(x - door) < BAY / 2;
    if (!hasDoor) concrete.push(box(BAY, 0.7, 0.22, x, 0.35, 0.11)); // plinth
    [1.5, 5, 8.3].forEach((sill, floor) => {
      if (hasDoor && floor === 0) return;
      const height = 2.4;
      glass.push(new PlaneGeometry(2.5, height).translate(x, sill + height / 2, 0.02));
      concrete.push(box(2.9, 0.14, 0.34, x, sill - 0.07, 0.17));
      concrete.push(box(2.9, 0.22, 0.2, x, sill + height + 0.11, 0.1));
      for (const side of [-1, 1]) concrete.push(box(0.2, height, 0.12, x + side * 1.35, sill + height / 2, 0.06));
      snow.push(box(2.8, 0.07, 0.26, x, sill + 0.035, 0.18));
    });
  }
  const wall = new Group();
  wall.add(mesh(concrete, materials.concrete), mesh(snow, materials.snow), mesh(glass, materials.glass));
  return wall;
}

/**
 * The corner of the building is at x = 0, z = 0, with the front facing +z. Turn
 * `doorLeaf` around y to open the door; 0 is closed. `snowMap` is in metres.
 */
export function createBuilding(snowMap: Texture): { building: Group; doorLeaf: Mesh } {
  const concreteMap = textures.concrete();
  concreteMap.repeat.set(1 / 4, 1 / 4);
  const materials = {
    concrete: new MeshLambertMaterial({ map: concreteMap }),
    snow: new MeshLambertMaterial({ map: snowMap }),
    glass: new MeshPhongMaterial({ map: textures.window(), specular: 0x2a3038, shininess: 40 }),
  };

  const front = facade(FRONT, FRONT + DOOR_X, materials);
  front.position.x = -FRONT;
  const side = facade(SIDE, undefined, materials);
  side.rotation.y = Math.PI / 2;
  const roof = mesh([box(FRONT, 0.2, SIDE, -FRONT / 2, HEIGHT, -SIDE / 2)], materials.snow);

  const steel = new MeshPhongMaterial({ map: textures.steelDoor(), specular: 0x222222, shininess: 20, side: 2 });
  // Two leaves share one texture. Each is hinged at its outer edge.
  const [fixedLeaf, doorLeaf] = [0, 1].map((half) => {
    const geometry = new PlaneGeometry(DOOR_WIDTH / 2, 2.4).translate((half ? -1 : 1) * DOOR_WIDTH / 4, 0, 0);
    const uv = geometry.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) + half) / 2);
    const leaf = mesh([geometry], steel);
    leaf.position.set(DOOR_X + (half ? 1 : -1) * DOOR_WIDTH / 2, 1.35, 0.06);
    return leaf;
  }) as [Mesh, Mesh];
  const inside = mesh([new PlaneGeometry(DOOR_WIDTH, 2.4).translate(DOOR_X, 1.35, 0.03)], new MeshLambertMaterial({ color: 0x050403 }));
  const surround = mesh([
    box(0.25, 2.65, 0.3, DOOR_X - 1.12, 1.4, 0.15), box(0.25, 2.65, 0.3, DOOR_X + 1.12, 1.4, 0.15),
    box(2.9, 0.18, 0.95, DOOR_X, 2.8, 0.47), // canopy
    box(3, 0.15, 1.5, DOOR_X, 0.075, 0.75), // step
  ], materials.concrete);
  const canopySnow = mesh([box(2.8, 0.1, 0.85, DOOR_X, 2.94, 0.47)], materials.snow);

  const pipe = mesh(
    [new CylinderGeometry(0.07, 0.07, HEIGHT, 8).translate(-0.95, HEIGHT / 2, 0.12)],
    new MeshLambertMaterial({ color: 0x2c2f31 }),
  );

  const building = new Group();
  building.add(front, side, roof, inside, fixedLeaf, doorLeaf, surround, canopySnow, pipe);
  return { building, doorLeaf };
}

/** Barrels with snow on top, standing at the given spots. */
export function createBarrels(
  spots: readonly (readonly [x: number, y: number, z: number])[], snowMap: Texture,
): Group {
  const capMap = snowMap.clone(); // shares the image, but covers each cap once
  capMap.repeat.set(1, 1);
  const sides = spots.map(([x, y, z], i) =>
    new CylinderGeometry(0.29, 0.29, 0.88, 14).rotateY(i * 1.7).translate(x, y + 0.44, z));
  const caps = spots.map(([x, y, z]) => new CylinderGeometry(0.24, 0.29, 0.08, 14).translate(x, y + 0.92, z));
  const group = new Group();
  group.add(
    mesh(sides, new MeshLambertMaterial({ map: textures.barrel() })),
    mesh(caps, new MeshLambertMaterial({ map: capMap })),
  );
  return group;
}

/** A straight fence along x at a given z, using a see-through texture. */
export function createFence(fromX: number, toX: number, z: number, groundAt: (x: number, z: number) => number): Group {
  const span = 3;
  const height = 2.3;
  const posts: BufferGeometry[] = [];
  const panels: BufferGeometry[] = [];
  const wires: BufferGeometry[] = [];
  for (let x = fromX; x <= toX; x += span) {
    const y = groundAt(x, z);
    posts.push(box(0.1, height + 0.5, 0.1, x, y + height / 2, z));
    if (x + span > toX) break;
    const middle = groundAt(x + span / 2, z);
    panels.push(new PlaneGeometry(span, height).translate(x + span / 2, middle + height / 2, z));
    for (const up of [0.12, 0.3]) wires.push(box(span, 0.015, 0.015, x + span / 2, middle + height + up, z));
  }
  const map = textures.chainLink();
  map.repeat.set(span / 0.5, height / 0.5);
  const dark = new MeshLambertMaterial({ color: 0x3a3d3f });
  const net = mesh(panels, new MeshLambertMaterial({ map, alphaTest: 0.4, side: 2 }));
  const group = new Group();
  group.add(mesh(posts, dark), mesh(wires, dark), net);
  return group;
}
