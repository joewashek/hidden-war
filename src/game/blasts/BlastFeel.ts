import type { Camera, Vector3 } from 'three';
import type { SoundPlayer } from '@lib/audio/SoundPlayer';
import { CameraShake } from '@lib/effects/CameraShake';
import { BLASTS, type Blast, type BlastName } from './blasts';

const SOUND_SPEED = 330; // metres per second, in cold air
const MUFFLED = 1000; // hertz: what gets through walls and an open doorway

/** What the player hears and feels of a blast, by how far away it is. */
export class BlastFeel {
  private readonly shake = new CameraShake();
  /** Seconds until the shock arrives, and how strong it is. */
  private readonly coming: { wait: number; strength: number; deafens: number }[] = [];

  private constructor(private readonly camera: Camera, private readonly sounds: SoundPlayer, private readonly recordings: ReadonlyMap<BlastName, AudioBuffer>) {}

  /** Loads the sounds of the kinds of blast that a mission has. */
  static async load(camera: Camera, sounds: SoundPlayer, names: readonly BlastName[], folder = 'assets/sounds/sfx'): Promise<BlastFeel> {
    const load = async (name: BlastName) => [name, await sounds.load(`${folder}/${BLASTS[name].sound.file}`)] as const;
    return new BlastFeel(camera, sounds, new Map(await Promise.all(names.map(load))));
  }

  /** `walls`: there are walls between the blast and the player. */
  explode(name: BlastName, at: Vector3, walls = false): void {
    const blast: Blast = BLASTS[name];
    const distance = this.camera.position.distanceTo(at);
    const wait = distance / SOUND_SPEED;
    this.sounds.play(this.recordings.get(name)!, {
      position: at, delay: wait, volume: blast.sound.volume * (walls ? 0.6 : 1), lowpass: walls ? MUFFLED : undefined,
      fullVolumeWithin: blast.sound.loudWithin, silentBeyond: blast.sound.silentBeyond, rate: 0.95 + Math.random() * 0.1,
    });
    const near = Math.max(1 - distance / blast.reach, 0) ** 1.3;
    this.coming.push({ wait, strength: blast.shake * near, deafens: walls ? 0 : blast.deafens * near });
  }

  /** Call after the camera got its place for this frame. */
  update(delta: number): void {
    for (const one of this.coming) {
      one.wait -= delta;
      if (one.wait > 0) continue;
      this.shake.add(one.strength);
      if (one.deafens > 0.15) this.sounds.deafen(one.deafens);
    }
    this.coming.splice(0, Infinity, ...this.coming.filter((one) => one.wait > 0));
    this.shake.apply(this.camera, delta);
  }
}
