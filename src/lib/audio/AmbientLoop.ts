import { seamless, type SeamlessOptions } from './seamless';
import type { SoundPlayer } from './SoundPlayer';

const SMOOTHING = 0.4; // seconds

/** A background sound that surrounds the player and never ends. Starts silent. `output` sends it elsewhere, such as through a filter. `rate` is speed and pitch. */
export class AmbientLoop {
  private readonly source: AudioBufferSourceNode;
  private readonly level: GainNode;

  constructor(player: SoundPlayer, sound: AudioBuffer, options: SeamlessOptions & { output?: AudioNode; rate?: number } = {}) {
    const { context } = player;
    const channels = Array.from({ length: sound.numberOfChannels }, (_, i) =>
      seamless(sound.getChannelData(i), sound.sampleRate, options));
    const buffer = context.createBuffer(channels.length, channels[0]!.length, sound.sampleRate);
    channels.forEach((channel, i) => buffer.copyToChannel(channel, i));
    this.source = new AudioBufferSourceNode(context, { buffer, loop: true, playbackRate: options.rate ?? 1 });
    this.level = new GainNode(context, { gain: 0 });
    this.source.connect(this.level).connect(options.output ?? player.output);
    this.source.start();
  }

  /** Moves smoothly to a volume, so this can be called every frame. */
  setVolume(volume: number): void {
    this.level.gain.setTargetAtTime(volume, this.level.context.currentTime, SMOOTHING);
  }

  dispose(): void {
    this.source.stop();
    this.source.disconnect();
    this.level.disconnect();
  }
}
