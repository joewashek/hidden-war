import type { MarkKind } from '@lib/effects/BulletMarks';

/** What flies off a surface when a bullet hits it. Speeds in metres per second, sizes in metres. */
export interface HitSettings {
  mark: MarkKind;
  markSize: number;
  /** Clouds of dust or powder. */
  dust: { count: number; color: number; opacity: number; size: readonly [number, number]; speed: number; life: number; falls: number };
  /** Solid pieces. */
  bits: { count: number; color: number; size: number; speed: number; long?: boolean };
  sparks: number;
}

/**
 * Larger and slower than in life, so that each can be told apart at night.
 * Add a surface here and it works with every weapon.
 */
export const SURFACES = {
  // Powder thrown high, with clumps that fall back. No sparks.
  snow: {
    mark: 'snow', markSize: 0.3,
    dust: { count: 14, color: 0xffffff, opacity: 0.95, size: [0.18, 1.1], speed: 4.2, life: 1.2, falls: 2 },
    bits: { count: 16, color: 0xf4f8ff, size: 0.06, speed: 4 }, sparks: 0,
  },
  // A hard, pale puff that hangs in the air
  concrete: {
    mark: 'concrete', markSize: 0.24,
    dust: { count: 10, color: 0xcfc9bd, opacity: 0.8, size: [0.12, 0.95], speed: 3.4, life: 2, falls: 0.2 },
    bits: { count: 12, color: 0xb5b1a8, size: 0.04, speed: 4.6 }, sparks: 4,
  },
  // Splinters more than dust
  wood: {
    mark: 'wood', markSize: 0.2,
    dust: { count: 5, color: 0xb89a70, opacity: 0.6, size: [0.08, 0.5], speed: 2, life: 0.9, falls: 0.5 },
    bits: { count: 18, color: 0xf0c78a, size: 0.13, speed: 4, long: true }, sparks: 0,
  },
  // Sparks, and hardly any smoke
  metal: {
    mark: 'metal', markSize: 0.17,
    dust: { count: 2, color: 0xa6a9ae, opacity: 0.4, size: [0.05, 0.35], speed: 0.8, life: 0.8, falls: 0 },
    bits: { count: 0, color: 0, size: 0, speed: 0 }, sparks: 34,
  },
} as const satisfies Record<string, HitSettings>;
export type Surface = keyof typeof SURFACES;
