import type { Vector3 } from 'three';
import { lengthen } from '@lib/audio/lengthen';
import { LineSound } from '@lib/audio/LineSound';
import type { SoundPlayer } from '@lib/audio/SoundPlayer';
import type { BurningFuse } from '@lib/effects/BurningFuse';

const VOLUME = 0.2;

/** The hiss of a burning fuse. It moves along with the spark, and gets stronger near the end. */
export class FuseSound {
  private readonly at = { x: 0, y: 0, z: 0, share: 1 };
  private readonly sound: LineSound;

  private constructor(player: SoundPlayer, hiss: AudioBuffer) {
    this.sound = new LineSound(player, hiss, { points: [this.at], spacing: 5, volume: 0, fullVolumeWithin: 1.2, silentBeyond: 14, blend: 0.3 });
  }

  static async load(player: SoundPlayer, file = 'assets/sounds/sfx/fuse.ogg'): Promise<FuseSound> {
    const short = await player.load(file);
    return new FuseSound(player, player.fromSamples(lengthen(short.getChannelData(0), short.sampleRate, 6)));
  }

  update(fuse: BurningFuse, listener: Vector3): void {
    const { x, y, z } = fuse.spark;
    Object.assign(this.at, { x, y, z });
    this.sound.volume = fuse.burning ? VOLUME * (fuse.hurrying ? 2 : 1) : 0;
    this.sound.update(listener);
  }

  dispose(): void {
    this.sound.dispose();
  }
}
