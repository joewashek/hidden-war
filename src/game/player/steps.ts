import { FootstepSound, type StepStyle } from '@lib/audio/footstepSound';
import type { PlayOptions, SoundPlayer } from '@lib/audio/SoundPlayer';
import type { Stance } from '@lib/player/CharacterMotor';

export type StepSurface = 'snow' | 'wet' | 'concrete' | 'metal' | 'wood';

/** The recordings for one surface. `volume` makes them sound as loud as snow: duller ones need more, on top of the levelling in `SoundPlayer`. */
export interface StepSet {
  recordings: readonly AudioBuffer[];
  volume: number;
  /** Seconds to skip at the start. */
  from?: number;
}
export type StepSets = Record<StepSurface, StepSet>;

const FOLDER = 'assets/sounds/sfx/';
/** `from` skips the quiet start of a recording, so that it sounds when the foot lands. Add recordings for more variety. */
const SURFACES: Record<StepSurface, { files: string[]; volume: number; from?: number }> = {
  snow: { files: [11, 12, 13, 14, 15].map((number) => `Corsica_S-Walking_on_snow_covered_gravel_and_ice_${number}.flac`), volume: 1 },
  wet: { files: ['270429__littlerobotsoundfactory__footstep_water_03.wav'], volume: 0.9, from: 0.1 },
  concrete: { files: Array.from({ length: 10 }, (_, i) => `step-concrete-${i}.ogg`), volume: 1.7 },
  metal: { files: Array.from({ length: 8 }, (_, i) => `step-metal-${i}.ogg`), volume: 0.8 },
  wood: { files: [1, 2, 3, 4].map((number) => `sfx100v2_footstep_wood_0${number}.ogg`), volume: 1.8, from: 0.015 },
};
const RUNNING = 5.5; // metres per second

/** How loud and dull the player's step is. Walking is only just heard over wind and water; going low is quieter still. */
export function stepStyle(kind: 'step' | 'land', stance: Stance, speed: number): StepStyle {
  if (kind === 'land') return { volume: 0.3, rate: 0.8 };
  if (stance === 'crouching') return { volume: 0.035, rate: 0.9, lowpass: 3000 };
  if (stance === 'prone') return { volume: 0.03, rate: 0.7, lowpass: 1800 };
  return speed > RUNNING ? { volume: 0.22, rate: 1.05 } : { volume: 0.085 };
}

/** One walker's steps: a separate stream of varied steps for each surface. */
export function stepVariety(sets: StepSets): Record<StepSurface, FootstepSound> {
  return Object.fromEntries(Object.entries(sets).map(([surface, { recordings }]) => [surface, new FootstepSound(recordings.length)])) as Record<StepSurface, FootstepSound>;
}

/** The player's own steps, on whatever they walk on. */
export class PlayerSteps {
  private readonly variety: Record<StepSurface, FootstepSound>;

  private constructor(private readonly sounds: SoundPlayer, readonly sets: StepSets) {
    this.variety = stepVariety(sets);
  }

  static async load(sounds: SoundPlayer): Promise<PlayerSteps> {
    const sets = await Promise.all(Object.entries(SURFACES).map(async ([surface, { files, volume, from }]) => {
      const recordings = await Promise.all(files.map((file) => sounds.load(FOLDER + file)));
      return [surface, { recordings, volume, from }] as [string, StepSet];
    }));
    return new PlayerSteps(sounds, Object.fromEntries(sets) as Record<string, StepSet> as StepSets);
  }

  play(surface: StepSurface, kind: 'step' | 'land', stance: Stance, speed: number, volume = 1): void {
    const { recording, ...options } = this.variety[surface].next(stepStyle(kind, stance, speed));
    const { recordings, volume: level, from } = this.sets[surface];
    const all: PlayOptions = { ...options, volume: (options.volume ?? 1) * level * volume, from };
    this.sounds.play(recordings[recording]!, all);
  }
}
