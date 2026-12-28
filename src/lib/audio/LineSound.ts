import { Vector3 } from 'three';
import { AmbientLoop } from './AmbientLoop';
import { lineLoudness, type SoundingPoint } from './lineLoudness';
import type { SeamlessOptions } from './seamless';
import type { SoundPlayer } from './SoundPlayer';

export interface LineSoundOptions extends SeamlessOptions {
  /** Evenly spaced. */
  points: readonly SoundingPoint[];
  /** Metres between the points. */
  spacing: number;
  volume?: number;
  /** Speed and pitch together, so that two machines with one recording differ. */
  rate?: number;
  fullVolumeWithin: number;
  silentBeyond: number;
}

const SMOOTHING = 0.15; // seconds

/** A never-ending sound from something long, such as a river, or from one place, such as a machine. Comes from its nearest loud part, duller from far off. */
export class LineSound {
  volume: number;
  /** 0 to 1, as last heard. */
  loudness = 0;
  private readonly loop: AmbientLoop;
  private readonly filter: BiquadFilterNode;
  private readonly panner: PannerNode;
  private readonly from = new Vector3();

  constructor(player: SoundPlayer, sound: AudioBuffer, private readonly options: LineSoundOptions) {
    const { context } = player;
    this.volume = options.volume ?? 1;
    this.filter = new BiquadFilterNode(context, { type: 'lowpass', frequency: 16000 });
    this.panner = new PannerNode(context, { panningModel: 'HRTF', rolloffFactor: 0 }); // only for direction
    this.filter.connect(this.panner).connect(player.output);
    this.loop = new AmbientLoop(player, sound, { ...options, output: this.filter });
  }

  update(listener: Vector3): void {
    const { points, spacing, fullVolumeWithin, silentBeyond } = this.options;
    const { from, panner } = this;
    this.loudness = lineLoudness(points, spacing, listener, fullVolumeWithin, silentBeyond, from);
    this.loop.setVolume(this.loudness * this.volume);
    if (this.loudness === 0) return;
    const now = panner.context.currentTime;
    this.filter.frequency.setTargetAtTime(16000 * (1 - 0.85 * Math.min(listener.distanceTo(from) / silentBeyond, 1)), now, SMOOTHING);
    panner.positionX.setTargetAtTime(from.x, now, SMOOTHING);
    panner.positionY.setTargetAtTime(from.y, now, SMOOTHING);
    panner.positionZ.setTargetAtTime(from.z, now, SMOOTHING);
  }

  dispose(): void {
    this.loop.dispose();
    this.filter.disconnect();
    this.panner.disconnect();
  }
}
