/** One layer of an explosion. Numbers in pairs are the least and the most. */
export interface BlastLayer {
  kind: 'fire' | 'smoke' | 'bits' | 'sparks';
  count: number;
  /** Where it goes: all round, a fountain, flat along the ground, or out of the opening of a room. */
  way: 'round' | 'up' | 'flat' | 'out';
  color?: number;
  opacity?: number;
  /** Width when it appears and when it is gone, in metres. */
  size: readonly [number, number];
  speed: readonly [number, number];
  life: readonly [number, number];
  /** Metres around the middle within which it starts. */
  within?: number;
  gravity?: number;
  drag?: number;
  /** Seconds after the bang that it starts, and over which it is spread. */
  after?: number;
  during?: number;
}

export interface Blast {
  /** Width of the first flash in metres. */
  flash: number;
  /** How far its light reaches, how bright it is and how long it takes to die away. A fire flickers. */
  light: {
    /** Metres above the blast. Higher gives shorter shadows. */
    above: number; color: number; reach: number; brightness: number; fades: number; flickers?: number;
  };
  layers: readonly BlastLayer[];
  /** Width of the mark on the ground. */
  scorch?: number;
  /** How fast a piece of something broken flies at 1 m, and how far away things still break, in metres. */
  force: number;
  breaksWithin: number;
  /** How hard it shakes the view and dulls the hearing right beside it (0 to 1), and how far that reaches. */
  shake: number;
  deafens: number;
  reach: number;
  /** A recording in the sounds folder. `loudWithin` and `silentBeyond` are metres. */
  sound: { file: string; volume: number; loudWithin: number; silentBeyond: number };
}

/** All sizes and times are our choice, made to be told apart. Add an entry for another kind. */
export const BLASTS = {
  // Quick and dirty: hardly any fire, a fountain of snow and frozen earth
  grenade: {
    flash: 2.6,
    light: { above: 0.7, color: 0xffd9a0, reach: 26, brightness: 170, fades: 0.14 },
    layers: [
      { kind: 'fire', count: 4, way: 'round', size: [0.5, 1.3], speed: [0.5, 2.5], life: [0.1, 0.2] },
      { kind: 'smoke', count: 34, way: 'up', color: 0xffffff, opacity: 1, size: [0.5, 2.6], speed: [5, 17], life: [1.1, 2.4], within: 0.3, gravity: 5, drag: 1.5 },
      { kind: 'smoke', count: 12, way: 'up', color: 0x3a332c, opacity: 0.8, size: [0.25, 1.4], speed: [3, 11], life: [0.7, 1.6], within: 0.2, gravity: 5, drag: 1.7 },
      { kind: 'smoke', count: 20, way: 'flat', color: 0xffffff, opacity: 0.7, size: [0.4, 2.2], speed: [3, 7], life: [0.8, 1.6], within: 0.3, gravity: 0.3, drag: 2.6 },
      { kind: 'bits', count: 34, way: 'up', color: 0x4a3f34, size: [0.12, 0.05], speed: [5, 13], life: [0.9, 1.9], gravity: 9.8, drag: 0.4 },
      { kind: 'bits', count: 20, way: 'up', color: 0xf4f8ff, size: [0.16, 0.06], speed: [4, 11], life: [0.8, 1.7], gravity: 9.8, drag: 0.5 },
      { kind: 'sparks', count: 26, way: 'round', color: 0xffb060, size: [0.05, 0.02], speed: [9, 26], life: [0.12, 0.4], gravity: 6, drag: 1.5 },
      { kind: 'smoke', count: 7, way: 'up', color: 0x8d9199, opacity: 0.4, size: [0.8, 3.2], speed: [0.3, 1], life: [3, 5.5], within: 0.5, gravity: -0.1, drag: 0.8, after: 0.15, during: 0.4 },
    ],
    scorch: 3, force: 9, breaksWithin: 4.5, shake: 0.8, deafens: 0.8, reach: 16,
    sound: { file: '94185__nbs-dark__explosion.wav', volume: 5, loudWithin: 8, silentBeyond: 700 },
  },
  // Shut in: from outside a flash, then dust shot out of the openings, then smoke that keeps rolling out
  charge: {
    flash: 2,
    light: { above: 0.4, color: 0xffe0b0, reach: 20, brightness: 170, fades: 0.13 },
    layers: [
      { kind: 'fire', count: 8, way: 'round', size: [0.5, 1.6], speed: [1, 4], life: [0.12, 0.3], within: 0.3 },
      { kind: 'smoke', count: 26, way: 'round', color: 0x9b968c, opacity: 0.8, size: [0.6, 2.4], speed: [2, 6], life: [4, 8], within: 0.6, gravity: 0, drag: 3 },
      { kind: 'bits', count: 26, way: 'round', color: 0x9aa0a4, size: [0.07, 0.03], speed: [4, 11], life: [0.5, 1.2], gravity: 9.8, drag: 0.4 },
      { kind: 'sparks', count: 40, way: 'round', color: 0xffc070, size: [0.035, 0.012], speed: [5, 16], life: [0.2, 0.8], gravity: 9.8, drag: 1 },
      // Out of the openings
      { kind: 'smoke', count: 22, way: 'out', color: 0xb8b2a6, opacity: 0.75, size: [0.4, 2], speed: [4, 12], life: [1, 2.4], within: 0.35, gravity: 0.3, drag: 2.2, after: 0.04, during: 0.18 },
      { kind: 'sparks', count: 14, way: 'out', color: 0xffc070, size: [0.03, 0.012], speed: [6, 14], life: [0.3, 0.8], gravity: 9.8, drag: 0.8, after: 0.05 },
      { kind: 'smoke', count: 70, way: 'out', color: 0xaaa69e, opacity: 0.6, size: [0.7, 3.2], speed: [0.5, 1.1], life: [3.5, 6], within: 0.4, gravity: -0.28, drag: 0.7, after: 0.6, during: 11 },
    ],
    force: 6, breaksWithin: 5, shake: 0.7, deafens: 0.9, reach: 14,
    // With debris falling. From outside only a thud, by the accounts of the men who were there: see BlastFeel.
    sound: { file: '388329__morganpurkis__explosion.wav', volume: 7, loudWithin: 8, silentBeyond: 500 },
  },
  // Slow and huge: a ball of fire that rises and rolls, then black smoke for a long time
  fuel: {
    flash: 7,
    light: { above: 4, color: 0xff8a35, reach: 90, brightness: 1500, fades: 1.1, flickers: 5 },
    layers: [
      { kind: 'fire', count: 16, way: 'round', size: [2, 6], speed: [3, 9], life: [0.6, 1.3], within: 1, gravity: -2, drag: 2.2 },
      { kind: 'fire', count: 26, way: 'up', size: [1.6, 6], speed: [4, 11], life: [1, 2.1], within: 1.3, gravity: -2.6, drag: 1.5, after: 0.08, during: 0.5 },
      { kind: 'smoke', count: 34, way: 'up', color: 0x2b2723, opacity: 0.85, size: [2, 8], speed: [3, 8], life: [4, 8], within: 1.6, gravity: -1.1, drag: 0.9, after: 0.5, during: 1.6 },
      { kind: 'smoke', count: 18, way: 'flat', color: 0xd7dce6, opacity: 0.4, size: [1, 5], speed: [6, 13], life: [1.2, 2.4], within: 1, gravity: 0, drag: 2 },
      { kind: 'sparks', count: 70, way: 'up', color: 0xff9a40, size: [0.12, 0.04], speed: [8, 24], life: [0.9, 2.4], gravity: 9, drag: 0.6 },
      { kind: 'bits', count: 26, way: 'up', color: 0x2a2826, size: [0.22, 0.1], speed: [8, 20], life: [1.4, 2.6], gravity: 9.8, drag: 0.3 },
      // Burns on
      { kind: 'fire', count: 90, way: 'up', size: [2, 0.7], speed: [1.2, 3.2], life: [0.5, 1], within: 1.4, gravity: -2, drag: 0.8, after: 1.2, during: 7 },
      { kind: 'smoke', count: 28, way: 'up', color: 0x2b2723, opacity: 0.6, size: [1, 5], speed: [1.5, 2.6], life: [3.5, 6], within: 0.9, gravity: -0.6, drag: 0.6, after: 1.5, during: 9 },
    ],
    scorch: 8, force: 13, breaksWithin: 9, shake: 1, deafens: 1, reach: 45,
    sound: { file: 'explosion-fuel.ogg', volume: 4, loudWithin: 16, silentBeyond: 1500 },
  },
} as const satisfies Record<string, Blast>;
export type BlastName = keyof typeof BLASTS;
