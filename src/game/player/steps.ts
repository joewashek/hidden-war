import { FootstepSound, type StepStyle } from '@lib/audio/footstepSound';
import type { PlayOptions, SoundPlayer } from '@lib/audio/SoundPlayer';
import type { Stance } from '@lib/player/CharacterMotor';

export type StepSurface = 'snow' | 'wet';

const FOLDER = 'assets/sounds/sfx/';
/** `from` skips the quiet start of a recording, so that it sounds when the foot lands. Add recordings for more variety. */
const SURFACES: Record<StepSurface, { files: string[]; volume: number; from?: number }> = {
  snow: { files: [11, 12, 13, 14, 15].map((number) => `Corsica_S-Walking_on_snow_covered_gravel_and_ice_${number}.flac`), volume: 1 },
  wet: { files: ['270429__littlerobotsoundfactory__footstep_water_03.wav'], volume: 0.9, from: 0.1 },
};
const RUNNING = 5.5; // metres per second

/** How loud and dull the player's step is. Walking is only just heard over wind and water; going low is quieter still. */
export function stepStyle(kind: 'step' | 'land', stance: Stance, speed: number): StepStyle {
  if (kind === 'land') return { volume: 0.3, rate: 0.8 };
  if (stance === 'crouching') return { volume: 0.035, rate: 0.9, lowpass: 3000 };
  if (stance === 'prone') return { volume: 0.03, rate: 0.7, lowpass: 1800 };
  return speed > RUNNING ? { volume: 0.22, rate: 1.05 } : { volume: 0.085 };
}

/** The player's own steps, on whatever they walk on. */
export class PlayerSteps {
  private readonly variety: Record<StepSurface, FootstepSound>;

  private constructor(private readonly sounds: SoundPlayer, readonly recordings: Record<StepSurface, AudioBuffer[]>) {
    this.variety = { snow: new FootstepSound(recordings.snow.length), wet: new FootstepSound(recordings.wet.length) };
  }

  static async load(sounds: SoundPlayer): Promise<PlayerSteps> {
    const load = (surface: StepSurface) => Promise.all(SURFACES[surface].files.map((file) => sounds.load(FOLDER + file)));
    const [snow, wet] = await Promise.all([load('snow'), load('wet')]);
    return new PlayerSteps(sounds, { snow, wet });
  }

  play(surface: StepSurface, kind: 'step' | 'land', stance: Stance, speed: number, volume = 1): void {
    const { recording, ...options } = this.variety[surface].next(stepStyle(kind, stance, speed));
    const { volume: level, from } = SURFACES[surface];
    const all: PlayOptions = { ...options, volume: (options.volume ?? 1) * level * volume, from };
    this.sounds.play(this.recordings[surface][recording]!, all);
  }
}
