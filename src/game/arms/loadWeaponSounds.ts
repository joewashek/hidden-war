import type { PlayOptions, SoundPlayer } from '@lib/audio/SoundPlayer';
import { TASKS, type Task, type TaskName } from './tasks';
import { WEAPONS, type Sound } from './weapons';

const VOLUME = 0.6;

/** Loads what these weapons and tasks need, and returns what plays one sound. `rate` slows it down with the picture, and `where` is for
 * sounds that aren't the player's own. */
export async function loadWeaponSounds(
  player: SoundPlayer, weapons: readonly string[], tasks: readonly TaskName[] = [], folder = 'assets/sounds/sfx',
): Promise<(sound: Sound, rate?: number, where?: PlayOptions) => void> {
  const used = weapons.flatMap((name): readonly Sound[] => {
    const { shotSound, emptySound, reloadSounds, cycleSounds = [] } = WEAPONS[name]!;
    return [...(shotSound ? [shotSound] : []), emptySound, ...reloadSounds, ...cycleSounds];
  });
  used.push(...tasks.flatMap((name) => (TASKS[name] as Task).sounds ?? []));
  const files = [...new Set(used.map((sound) => sound.file))];
  const recordings = new Map(await Promise.all(files.map(async (file) => [file, await player.load(`${folder}/${file}`)] as const)));
  return ({ file, from, to, volume = VOLUME, fade, pitch = 1, vary = 0 }, rate = 1, where) => player.play(recordings.get(file)!, {
    volume, fade, from, seconds: to - from, rate: rate * pitch * (1 + (Math.random() * 2 - 1) * vary), ...where,
  });
}
