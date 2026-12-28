/** The behaviour of a weapon in the hand. Handling needs only this. */
export interface Mechanism {
  /** Rounds in a full magazine. */
  rounds: number;
  /** Rounds per minute, or the most it can manage if each shot needs a pull of the trigger. */
  rate: number;
  /** Goes on firing while the trigger is held, fires once for each pull, or needs its bolt worked after
   * each shot, for which it has a "cycle" move. "none" is no gun at all: it is only raised and lowered, and
   * used through tasks. */
  fire: 'auto' | 'single' | 'bolt' | 'none';
}

/** A part that slides along the weapon with each shot, such as a bolt or its knob. */
export interface Slide {
  /** Name of the part in the model. */
  part: string;
  /** Metres from where it was modelled, towards the muzzle. */
  back: number;
  forward: number;
  /** Where it waits for the next shot. */
  rests: 'back' | 'forward';
  /** Stays back once the magazine is empty. */
  locksWhenEmpty: boolean;
  /** Seconds it takes there and back. */
  stroke: number;
  /** Seconds into reloading an empty weapon when it is let go. Leave out if it stays where it is. */
  releasedAt?: number;
}

/** A part of a recording, in seconds. */
export interface Sound {
  file: string;
  from: number;
  to: number;
  /** 1 is the common level of all recordings. Leave out for the sounds of handling. */
  volume?: number;
  /** Seconds over which it dies away at the end. */
  fade?: number;
  /** Higher or lower than recorded: 1 is unchanged. */
  pitch?: number;
  /** How much its pitch differs from one time to the next, so that repeats don't sound the same: 0.03 is 3%. */
  vary?: number;
}

/** What a shot looks like. Used by Gunfire. */
export interface ShotLook {
  /** Width of the flash in metres, and how bright its light is. */
  flash: number;
  light: number;
  /** Clouds of smoke per shot. */
  smoke: number;
}

type Triple = readonly [x: number, y: number, z: number];

/** How empty cases leave the weapon. Places and speeds are the model's: +z to the muzzle, -x to the player's right. */
export interface Ejection {
  from: Triple;
  /** Metres per second. */
  velocity: Triple;
  /** Of the case, in metres. */
  length: number;
  radius: number;
  /** Seconds into working the bolt, and into reloading an empty weapon. Leave out if each shot throws its own. */
  onCycle?: number;
  onReload?: number;
}

/** A sound of the reload, or of working the bolt, and how many seconds into it that starts. */
export interface SoundCue extends Sound {
  at: number;
  /** Only heard if the weapon was empty. */
  whenEmpty?: boolean;
}

export interface RecoilSettings {
  /** How hard a shot throws the weapon back, in metres per second, and its muzzle up, in radians per second. */
  back: number;
  up: number;
  /** How firmly it is brought back: the pull of the spring, and what stops it swinging. */
  stiffness: number;
  damping: number;
  /** Degrees each shot of a steady weapon, held at the shoulder, turns the player's view: up, to the
   * right, and at random to either side. */
  climb: number;
  drift: number;
  wander: number;
  /** How many times harder it kicks from the hip. */
  fromHip: number;
  /** How much each shot of a burst takes away of the player's control: 1 is all of it. */
  tiring: number;
  /** How many times harder it kicks once out of control. */
  hotter: number;
  /** Seconds without a shot before the player gets a grip on it again, and how long that takes. */
  pause: number;
  calms: number;
  /** The part of the climb that comes back by itself: 0 to 1. The rest is up to the player. */
  settles: number;
}

/** Half the angle of the cone that shots land in, in degrees. */
export interface SpreadSettings {
  aimed: number;
  hip: number;
  /** Added when out of control, and when walking. */
  hot: number;
  moving: number;
}

/**
 * All that makes one weapon differ from another in the player's hands. A new one needs an entry
 * here, a model, and its moves in tools/models/arms-moves.py, which also set how long they take.
 */
export interface Weapon extends Mechanism {
  /** Names of the model's parts that the moves carry: what comes off in the hand, the cartridges on a
   * clip, and a bolt worked by hand. */
  parts: { loose?: string; load?: string; bolt?: string };
  /** Parts only seen while reloading. */
  reloadOnly?: readonly string[];
  slide?: Slide;
  recoil: RecoilSettings;
  spread: SpreadSettings;
  /** Where the bullet comes out, in the model. */
  muzzle: Triple;
  look: ShotLook;
  ejects: Ejection;
  /** Heard for every shot. */
  shotSound?: Sound;
  /** The trigger, with nothing left to fire. */
  emptySound: Sound;
  /** In order. Weapons can share a recording and use different parts of it. */
  reloadSounds: readonly SoundCue[];
  cycleSounds?: readonly SoundCue[];
  /** How much of the sway and walking bob is left when aiming: 0 to 1. */
  aimedSway: number;
}

/**
 * Of a submachine gun: magazine out (0 to 0.5), magazine in (1.35 to 2.25), and cocking (2.95 to
 * 3.75), for weapons whose bolt has to be worked after a reload.
 */
const MAGAZINE_CHANGE = '677160__serutonin-deprivd__uzi-submachine-gun-being-reloaded-while-empty-full-sequence.wav';

const GUNSHOT = '876004__signaturesoundsorg__gun_shot_85.wav';

/** Only the catch of the magazine, speeded up to sound smaller. */
const CLICK: Sound = { file: MAGAZINE_CHANGE, from: 0.07, to: 0.2, volume: 1.2, fade: 0.05, pitch: 1.6, vary: 0.05 };

/** For what doesn't shoot: nothing here is ever used. */
const NO_GUN: Weapon = {
  rounds: 0, rate: 60, fire: 'none', parts: {},
  recoil: { back: 0, up: 0, stiffness: 1, damping: 1, climb: 0, drift: 0, wander: 0, fromHip: 1, tiring: 0, hotter: 1, pause: 0, calms: 1, settles: 0 },
  spread: { aimed: 0, hip: 0, hot: 0, moving: 0 },
  muzzle: [0, 0, 0], look: { flash: 0, light: 0, smoke: 0 }, ejects: { from: [0, 0, 0], velocity: [0, 0, 0], length: 0, radius: 0 },
  emptySound: CLICK, reloadSounds: [], aimedSway: 1,
};

export const WEAPONS: Readonly<Record<string, Weapon>> = {
  // It fires as the bolt runs forward, so the bolt waits at the back. The rate and the bolt staying
  // back when empty are from magazine articles; see docs/missions/vemork.md.
  thompson: {
    rounds: 20, rate: 650, fire: 'auto', parts: { loose: 'magazine' },
    slide: { part: 'cocking-knob', back: -0.1, forward: 0.035, rests: 'back', locksWhenEmpty: true, stroke: 0.09 },
    recoil: {
      back: 0.55, up: 0.42, stiffness: 260, damping: 22,
      climb: 0.42, drift: 0.09, wander: 0.22, fromHip: 1.3,
      tiring: 0.09, hotter: 2.4, pause: 0.16, calms: 0.55, settles: 0.3,
    },
    spread: { aimed: 0.25, hip: 1.5, hot: 1.3, moving: 1.4 },
    muzzle: [0, 0.092, 0.51], look: { flash: 0.3, light: 9, smoke: 1 },
    ejects: { from: [-0.024, 0.09, 0.12], velocity: [-2.3, 1.5, -0.3], length: 0.0228, radius: 0.006 },
    // One shot of a light machine gun. Up to eight overlap, and any louder they would distort.
    shotSound: { file: 'lmg_fire01.mp3', from: 0, to: 0.7, volume: 1.8, fade: 0.35, vary: 0.04 },
    emptySound: { ...CLICK, pitch: 1.4 },
    // Loudest just as the magazine comes free, and as the new one is pushed home. No cocking: the bolt is back.
    reloadSounds: [
      { file: MAGAZINE_CHANGE, at: 0.29, from: 0, to: 0.5 },
      { file: MAGAZINE_CHANGE, at: 1.4, from: 1.35, to: 2.3 },
    ],
    aimedSway: 0.2,
  },
  // One shot for each pull, and it flips up in one hand. The rate is only how fast a finger can go.
  colt: {
    rounds: 7, rate: 380, fire: 'single', parts: { loose: 'magazine' },
    slide: { part: 'slide', back: -0.045, forward: 0, rests: 'forward', locksWhenEmpty: true, stroke: 0.08, releasedAt: 1.8 },
    recoil: {
      back: 0.6, up: 1.9, stiffness: 240, damping: 20,
      climb: 1.5, drift: 0.12, wander: 0.45, fromHip: 1.3,
      tiring: 0.3, hotter: 1.8, pause: 0.28, calms: 0.6, settles: 0.6,
    },
    spread: { aimed: 0.3, hip: 1.8, hot: 1.6, moving: 1.3 },
    muzzle: [0, 0.067, 0.183], look: { flash: 0.26, light: 8, smoke: 2 },
    ejects: { from: [-0.014, 0.078, 0.07], velocity: [-1.7, 2.1, -0.7], length: 0.0228, radius: 0.006 },
    shotSound: { file: GUNSHOT, from: 0.03, to: 0.9, volume: 2.5, fade: 0.25, vary: 0.03 },
    emptySound: { ...CLICK, pitch: 1.8 },
    reloadSounds: [
      { file: MAGAZINE_CHANGE, at: 0.28, from: 0, to: 0.5 },
      { file: MAGAZINE_CHANGE, at: 1.08, from: 1.55, to: 2.3 },
      { file: MAGAZINE_CHANGE, at: 1.68, from: 3.38, to: 3.75, whenEmpty: true },
    ],
    aimedSway: 0.35,
  },
  // One accurate, heavy shot, then the bolt. The rate only keeps two shots apart; the bolt takes longer.
  rifle: {
    rounds: 5, rate: 120, fire: 'bolt', parts: { loose: 'charger', load: 'cartridges', bolt: 'bolt' },
    reloadOnly: ['charger', 'cartridges'],
    recoil: {
      back: 1.5, up: 1.5, stiffness: 200, damping: 19,
      climb: 2.6, drift: 0.25, wander: 0.5, fromHip: 1.3,
      tiring: 0.5, hotter: 1.3, pause: 0.4, calms: 0.8, settles: 0.75,
    },
    spread: { aimed: 0.06, hip: 2.4, hot: 0.5, moving: 1.8 },
    muzzle: [0, 0.052, 0.815], look: { flash: 0.5, light: 16, smoke: 3 },
    ejects: { from: [-0.012, 0.062, 0.14], velocity: [-1.5, 1.7, -0.9], length: 0.057, radius: 0.006, onCycle: 0.4, onReload: 0.45 },
    // Stand-ins until there are recordings of a rifle: the pistol's shot, lower and longer, and the cocking of
    // a submachine gun.
    shotSound: { file: GUNSHOT, from: 0.03, to: 1.2, volume: 2.8, fade: 0.4, pitch: 0.78, vary: 0.02 },
    emptySound: CLICK,
    cycleSounds: [
      { file: MAGAZINE_CHANGE, at: 0.2, from: 2.95, to: 3.36 },
      { file: MAGAZINE_CHANGE, at: 0.62, from: 3.38, to: 3.75 },
    ],
    reloadSounds: [
      { file: MAGAZINE_CHANGE, at: 0.26, from: 2.95, to: 3.36 },
      { file: MAGAZINE_CHANGE, at: 1.6, from: 1.55, to: 1.86 },
      { file: MAGAZINE_CHANGE, at: 1.92, from: 1.94, to: 2.3 },
      { file: MAGAZINE_CHANGE, at: 2.6, from: 3.38, to: 3.75 },
    ],
    aimedSway: 0.3,
  },
  // Used through the task "silence"; see Takedown.ts.
  knife: NO_GUN,
};

/** Where the slide is, this many seconds after a shot, and into reloading. */
export function slideAt(slide: Slide, sinceShot: number, rounds: number, reloading = 0): number {
  const rest = slide[slide.rests];
  const other = slide.rests === 'back' ? slide.forward : slide.back;
  const stroke = Math.min(sinceShot / slide.stroke, 1);
  if (reloading >= (slide.releasedAt ?? Infinity)) return rest;
  if (rounds === 0 && slide.locksWhenEmpty && stroke >= 0.5) {
    return slide.rests === 'back' ? other + (rest - other) * (stroke * 2 - 1) : slide.back;
  }
  return rest + (other - rest) * (1 - Math.abs(stroke * 2 - 1));
}
