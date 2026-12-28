import type { Vector3 } from 'three';
import { FootstepSound } from '@lib/audio/footstepSound';
import type { SoundPlayer } from '@lib/audio/SoundPlayer';
import type { BulletHit } from './Bullets';

type Struck = BulletHit['what'];

const FOLDER = 'assets/sounds/sfx/';
/** How many recordings there are of each, made by tools/build-layered-sounds.py. */
const RECORDINGS: Record<Struck, number> = { concrete: 6, metal: 5, wood: 6, snow: 5, man: 2 };
/** How often a bullet glances off with a whine: 0 to 1. More than now and then soon grates. */
const RICOCHETS: Partial<Record<Struck, number>> = { metal: 0.35, concrete: 0.2 };
const RICOCHET = { recordings: 4, volume: 0.6, later: 0.02 }; // volume beside the hit itself; seconds after it
const VOLUME = 1.7; // a shot is about 2.5
const PASSING = 1.4; // volume of a bullet going by
const FULL_WITHIN = 6; // metres
const SILENT_BEYOND = 150;
const SPEED_OF_SOUND = 340; // metres per second

/** What is heard where a bullet strikes. From far off it comes a little later than it is seen. */
export class HitSounds {
  private readonly variety: Record<Struck, FootstepSound>;
  private readonly whine = new FootstepSound(RICOCHET.recordings);

  private constructor(private readonly sounds: SoundPlayer, private readonly recordings: Record<Struck, AudioBuffer[]>, private readonly ricochets: AudioBuffer[], private readonly passing: AudioBuffer) {
    this.variety = Object.fromEntries(Object.entries(recordings).map(([what, { length }]) => [what, new FootstepSound(length)])) as Record<Struck, FootstepSound>;
  }

  static async load(sounds: SoundPlayer): Promise<HitSounds> {
    const all = (name: string, count: number) => Promise.all(Array.from({ length: count }, (_, i) => sounds.load(`${FOLDER}${name}-${i}.ogg`)));
    const [passing, ricochets, ...hits] = await Promise.all([
      sounds.load(`${FOLDER}bullet-past.ogg`),
      all('ricochet', RICOCHET.recordings),
      ...Object.entries(RECORDINGS).map(async ([what, count]) => [what, await all(`hit-${what}`, count)] as const),
    ]);
    return new HitSounds(sounds, Object.fromEntries(hits) as Record<Struck, AudioBuffer[]>, ricochets, passing);
  }

  /** A bullet that just misses the player. `point` is where it came closest. */
  pass(point: Vector3): void {
    this.sounds.play(this.passing, { position: point, volume: PASSING, rate: 0.9 + Math.random() * 0.2, fullVolumeWithin: 1, silentBeyond: 12 });
  }

  /** `distance` is in metres from the player's ears. `rate` slows it down with the picture. */
  play(what: Struck, point: Vector3, distance: number, rate = 1): void {
    const sound = (recordings: AudioBuffer[], variety: FootstepSound, volume: number, later: number) => {
      const { recording, ...varied } = variety.next({ volume, rate, lowpass: 16000 });
      this.sounds.play(recordings[recording]!, {
        ...varied, position: point, delay: distance / SPEED_OF_SOUND + later, fullVolumeWithin: FULL_WITHIN, silentBeyond: SILENT_BEYOND,
      });
    };
    sound(this.recordings[what], this.variety[what], VOLUME, 0);
    if (Math.random() < (RICOCHETS[what] ?? 0)) sound(this.ricochets, this.whine, VOLUME * RICOCHET.volume, RICOCHET.later);
  }
}
