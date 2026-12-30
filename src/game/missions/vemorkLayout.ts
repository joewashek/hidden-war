import type { NavPoint } from '@lib/navigation/NavGrid';
import type { BoxObstacle } from '@lib/player/boxObstacles';
import type { Ground } from '@lib/player/CharacterMotor';
import type { HeightField } from '@lib/terrain/HeightField';
import places from './vemork-places.json';

// Where everything at Vemork stands, and what gets in the way. No graphics in here. What is measured, worked out and
// made up is in vemork-places.json and docs/missions/vemork.md, "Site plan".
type Point = [x: number, z: number];

function place(name: string) {
  const found = places.find((one) => one.name === name);
  if (!found) throw new Error(`No place called ${name}`);
  return found;
}
export function spot(name: string): NavPoint {
  const [x, z] = place(name).spot as Point;
  return { x, z };
}
export const line = (name: string): NavPoint[] => (place(name).line as Point[]).map(([x, z]) => ({ x, z }));
export function area(name: string): BoxObstacle {
  const corners = place(name).area as Point[];
  const [xs, zs] = [corners.map(([x]) => x), corners.map(([, z]) => z)];
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
}

export const FACTORY = area('Hydrogen factory');
export const ROOM = area('Cell room');
export const HOUSES = [1, 2, 3, 4, 5].map((number) => area(`House ${number}`));
export const START = spot('Start');
export const GATE = spot('Railway gate');
export const HALT = spot('Final halt');
export const TUNNEL = spot('Tunnel opening');
export const WINDOW = spot('Window');
export const DOOR = spot('Basement door');

/** Metres above the sea. The room opens onto the lower ground on the side of the gorge, as in the sketch of the plant. */
export const FLOOR = 545.5;
export const CEILING = FLOOR + 3.6;
export const WALL = 0.3;
/** Half the width of the openings, in metres. */
export const HALF = { gate: 1.8, door: 0.7, tunnel: 0.6 };
export const FENCE_HIGH = 2.4;
/** Where the charge goes: against the middle of the row of cells. Which way the row stood is made up. */
export const CHARGE = { x: 41, y: FLOOR + 0.55, z: -57.4 };
export const CELLS = Array.from({ length: 18 }, (_, i) => ({ x: CHARGE.x + (i - 8.5) * 0.42, z: CHARGE.z - 0.16 }));

/** Makes room for the cell room and the tunnel in the measured ground. */
export const shapeGround = (measured: HeightField): HeightField => measured.withLevels([
  { minX: ROOM.minX - 2, maxX: ROOM.maxX, minZ: ROOM.maxZ, maxZ: TUNNEL.z - 2, level: FLOOR - 1.5, margin: 2 },
  { minX: ROOM.minX - 2, maxX: ROOM.maxX + 6, minZ: ROOM.minZ - 6, maxZ: ROOM.maxZ, level: FLOOR - 0.1, margin: 6 },
]);

export const inRoom = (x: number, z: number): boolean => x > ROOM.minX && x < ROOM.maxX + WALL && z > ROOM.minZ - WALL && z <= ROOM.maxZ;
export const inTunnel = (x: number, z: number): boolean => Math.abs(x - TUNNEL.x) < 1.6 && z > ROOM.maxZ && z < TUNNEL.z;

/** What people stand on: the ground outside, the floor of the room, and the tunnel that slopes down to it. */
export function withFloors(outside: Ground): Ground {
  const top = outside.heightAt(TUNNEL.x, TUNNEL.z);
  return {
    heightAt(x, z) {
      if (inRoom(x, z)) return FLOOR;
      if (inTunnel(x, z)) return FLOOR + ((top - FLOOR) * (z - ROOM.maxZ)) / (TUNNEL.z - ROOM.maxZ);
      return outside.heightAt(x, z);
    },
  };
}

/** Low things to hide behind: middle, size along x and z, and height. All made up. */
export const COVER: readonly (readonly [x: number, z: number, wide: number, deep: number, high: number])[] = [
  [92, 3.2, 8, 2.6, 3], [79, 3.6, 8, 2.6, 3], // goods wagons on the track
  [148, -13, 2.4, 1.6, 1.2], [128, -9, 3, 1.4, 1.2], [112, -15, 1.6, 2.6, 1.2], [76, -11, 2.8, 1.4, 1.2], [58, -22, 1.4, 2.4, 1.2],
  [38, -21, 2.6, 1.2, 1.2], [4, -33, 1.4, 2, 1.2], [54, -70, 1.6, 2.4, 1.2], [40, -72, 3, 1.4, 1.2], [20, -69, 2.4, 1.4, 1.2],
];
const cover = (ground: Ground) => COVER.map(([x, z, wide, deep, high]): BoxObstacle => ({
  minX: x - wide / 2, maxX: x + wide / 2, minZ: z - deep / 2, maxZ: z + deep / 2, maxY: ground.heightAt(x, z) + high,
}));

/** Things that stand shut until the player opens them. */
export type Barrier = 'gate' | 'window' | 'door';

export interface Obstacles {
  all: BoxObstacle[];
  open(barrier: Barrier, open: boolean): void;
}

export function createObstacles(ground: Ground): Obstacles {
  const { minX, maxX, minZ, maxZ } = ROOM;
  const { door, tunnel, gate } = HALF;
  const shut: Record<Barrier, BoxObstacle> = {
    gate: { minX: GATE.x - 0.05, maxX: GATE.x + 0.05, minZ: GATE.z - gate, maxZ: GATE.z + gate, seeThrough: true },
    window: { minX: WINDOW.x - door, maxX: WINDOW.x + door, minZ: minZ - WALL, maxZ: minZ },
    door: { minX: maxX, maxX: maxX + WALL, minZ: DOOR.z - door, maxZ: DOOR.z + door },
  };
  const barriers = { gate: { ...shut.gate }, window: { ...shut.window }, door: { ...shut.door } };
  const all: BoxObstacle[] = [
    // The factory, all but the room and its tunnel
    { ...FACTORY, minZ: minZ - WALL, maxX: minX },
    { minX, maxX: TUNNEL.x - tunnel, minZ: maxZ, maxZ: FACTORY.maxZ }, { minX: TUNNEL.x + tunnel, maxX: maxX + WALL, minZ: maxZ, maxZ: FACTORY.maxZ },
    { minX, maxX: WINDOW.x - door, minZ: minZ - WALL, maxZ: minZ }, { minX: WINDOW.x + door, maxX: maxX + WALL, minZ: minZ - WALL, maxZ: minZ },
    { minX: maxX, maxX: maxX + WALL, minZ: minZ - WALL, maxZ: DOOR.z - door }, { minX: maxX, maxX: maxX + WALL, minZ: DOOR.z + door, maxZ },
    { minX: CELLS[0]!.x - 0.2, maxX: CELLS.at(-1)!.x + 0.2, minZ: CHARGE.z - 0.32, maxZ: CHARGE.z - 0.02, maxY: FLOOR + 1.6 },
    ...['Power station', 'Annex with the railway door', 'Gas cleaning', 'Gas tanks', 'Guardhouse', 'Pipes'].map(area), ...HOUSES,
    ...cover(ground),
    ...Object.values(barriers),
  ];
  // The fence runs at an angle, so it is made of short pieces
  const fence = line('Fence');
  for (let i = 1; i < fence.length; i++) {
    const [a, b] = [fence[i - 1]!, fence[i]!];
    if (a.x === GATE.x && b.x === GATE.x) {
      for (const [from, to] of [[a.z, GATE.z - gate], [GATE.z + gate, b.z]] as const) all.push({ minX: a.x - 0.05, maxX: a.x + 0.05, minZ: from, maxZ: to, seeThrough: true });
      continue;
    }
    const pieces = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.8);
    for (let k = 0; k < pieces; k++) {
      const [x0, x1] = [a.x + ((b.x - a.x) * k) / pieces, a.x + ((b.x - a.x) * (k + 1)) / pieces];
      const [z0, z1] = [a.z + ((b.z - a.z) * k) / pieces, a.z + ((b.z - a.z) * (k + 1)) / pieces];
      all.push({ minX: Math.min(x0, x1), maxX: Math.max(x0, x1), minZ: Math.min(z0, z1), maxZ: Math.max(z0, z1), seeThrough: true });
    }
  }
  return {
    all,
    open(barrier, open) {
      Object.assign(barriers[barrier], open ? { minX: Infinity, maxX: Infinity, minZ: Infinity, maxZ: Infinity } : shut[barrier]);
    },
  };
}

/** Metres from a line of points. */
export function awayFrom(points: readonly NavPoint[], x: number, z: number): number {
  let least = Infinity;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1]!, points[i]!];
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const t = Math.min(Math.max(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz), 0), 1);
    least = Math.min(least, Math.hypot(x - a.x - dx * t, z - a.z - dz * t));
  }
  return least;
}
