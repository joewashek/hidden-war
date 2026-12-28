import type { Sound } from './weapons';

/** Something used for a task, by the name of its model. */
export interface Tool {
  /** Parts of the model that the moves carry by themselves, by bone. */
  parts: { loose?: string; load?: string; bolt?: string; extra?: string };
}

export const TOOLS: Readonly<Record<string, Tool>> = {
  cutters: { parts: { loose: 'handle-top', load: 'handle-bottom', bolt: 'jaw-top', extra: 'jaw-bottom' } },
  charge: { parts: {} },
  matches: { parts: { loose: 'match' } },
};

/** Work done with the hands and no gun. All times are in seconds from its start. */
export interface Task {
  /** The movement in arms-moves. */
  move: string;
  tool?: string;
  /** Where the thing worked on has to be, seen from the player's eyes with their head level, in metres. */
  target: { ahead: number; below: number };
  /** How far the player looks down at it, in radians. */
  lookDown: number;
  /** What the game must react to. */
  events: readonly { name: string; at: number }[];
  /** When the tool leaves the hands and stays behind. */
  leavesToolAt?: number;
  /** A flame on a part of the tool, at a place on that part. */
  flame?: { part: string; at: readonly [number, number, number]; from: number; to: number };
  /** When the player throws themselves forward, and how far in metres. */
  lunges?: readonly { at: number; forward: number }[];
  /** Made by tools/build-layered-sounds.py, which tells how loud those of one task are beside each other. */
  sounds?: readonly (Sound & { at: number })[];
}

/** The targets and times match the moves in tools/models/arms-moves.py: change them together. */
export const TASKS = {
  cut: {
    move: 'cut', tool: 'cutters', target: { ahead: 0.86, below: 0.36 }, lookDown: 0.4,
    events: [{ name: 'bite', at: 1.15 }, { name: 'cut', at: 1.97 }],
    sounds: [
      { file: 'cut-bite.ogg', at: 1.15, from: 0, to: 0.14, volume: 0.14 },
      { file: 'cut-through.ogg', at: 1.97, from: 0, to: 0.86, volume: 0.6 },
    ],
  },
  shove: {
    move: 'shove', target: { ahead: 0.75, below: 0.2 }, lookDown: 0.06,
    events: [{ name: 'hit', at: 0.75 }, { name: 'forced', at: 1.45 }],
    lunges: [{ at: 0.75, forward: 0.24 }, { at: 1.45, forward: 0.3 }],
    sounds: [
      { file: 'door-shoved.ogg', at: 0.75, from: 0, to: 0.27, volume: 0.71 },
      { file: 'door-gives.ogg', at: 1.45, from: 0, to: 0.39, volume: 0.9 },
    ],
  },
  placeCharge: {
    move: 'place-charge', tool: 'charge', target: { ahead: 0.6, below: 0.34 }, lookDown: 0.42,
    events: [{ name: 'placed', at: 2.75 }], leavesToolAt: 2.75,
    sounds: [
      { file: 'charge-cloth.ogg', at: 0.35, from: 0, to: 0.51, volume: 0.22 },
      { file: 'charge-leather.ogg', at: 1.5, from: 0, to: 0.17, volume: 0.11 },
      { file: 'charge-down.ogg', at: 2.75, from: 0, to: 0.2, volume: 0.4 },
    ],
  },
  lightFuse: {
    move: 'light-fuse', tool: 'matches', target: { ahead: 0.5, below: 0.25 }, lookDown: 0.4,
    events: [{ name: 'struck', at: 1.0 }, { name: 'lit', at: 2.6 }],
    flame: { part: 'match', at: [0, 0, 0.047], from: 1.0, to: 2.9 },
    sounds: [{ file: 'match.ogg', at: 1.0, from: 0, to: 1.9, volume: 0.45 }],
  },
} as const satisfies Record<string, Task>;

export type TaskName = keyof typeof TASKS;

/** How far the player has been thrown forward, in metres: a short run-up, the blow, and back. */
export function lungeAt(task: Task, time: number): number {
  let forward = 0;
  for (const lunge of task.lunges ?? []) {
    const t = time - lunge.at;
    if (t < -0.42 || t > 0.4) continue;
    if (t < -0.14) forward -= lunge.forward * 0.3 * Math.sin(((t + 0.42) / 0.28) * Math.PI / 2);
    else if (t < 0) forward += lunge.forward * (-0.3 + 1.3 * ((t + 0.14) / 0.14) ** 2);
    else forward += lunge.forward * (1 - Math.min(t / 0.4, 1)) ** 2;
  }
  return forward;
}
