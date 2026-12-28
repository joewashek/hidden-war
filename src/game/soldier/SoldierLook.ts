export const HEIGHTS = { shorter: 0.955, normal: 1, taller: 1.045 } as const; // 168, 176 and 184 cm
/** How far the body shape is pushed. The model was made for 1, but stretches well beyond it. */
export const BUILDS = { thin: -1.5, normal: 0, heavy: 2 } as const;
/** Parts of the face that can be changed, each from -1 to 1 with 0 as the average. */
export const FACE_TRAITS = ['cheekbones', 'jaw', 'nose', 'brow'] as const;

export type Height = keyof typeof HEIGHTS;
export type Build = keyof typeof BUILDS;
export type FaceTrait = (typeof FACE_TRAITS)[number];

/** Everything that makes one soldier look different from the next. */
export interface SoldierLook extends Record<FaceTrait, number> {
  height: Height;
  build: Build;
  /** -1 is pale, 1 is weather-beaten. */
  skinTone: number;
  helmet: boolean;
  gloves: boolean;
  /** Slung across his back. */
  rifle: boolean;
}

export const AVERAGE_LOOK: Readonly<SoldierLook> = {
  height: 'normal', build: 'normal', skinTone: 0, cheekbones: 0, jaw: 0, nose: 0, brow: 0, helmet: true, gloves: true, rifle: true,
};

/** Makes up a soldier. Pass a seeded `random` to get the same man every time. */
export function randomLook(random: () => number = Math.random): SoldierLook {
  // Most men are near the average: the mean of two numbers is more often in the middle.
  const trait = () => random() + random() - 1;
  const pick = <T extends string>(rare: T, common: T, other: T) => {
    const roll = random();
    return roll < 0.27 ? rare : roll < 0.73 ? common : other;
  };
  return {
    ...AVERAGE_LOOK,
    height: pick<Height>('shorter', 'normal', 'taller'),
    build: pick<Build>('thin', 'normal', 'heavy'),
    skinTone: trait(), cheekbones: trait(), jaw: trait(), nose: trait(), brow: trait(),
  };
}

/** Random numbers from 0 to 1 that repeat for the same seed. */
export function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
