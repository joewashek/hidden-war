import type { SoundPlayer } from './SoundPlayer';

const LOW = 170;
const HIGH = 430;
const WAIL = 7; // seconds from one peak to the next

/** A generated air-raid style siren that winds up, wails and winds down. */
export class Siren {
  private readonly tone: OscillatorNode;
  private readonly wail: OscillatorNode;
  private readonly depth: GainNode;
  private readonly level: GainNode;

  constructor(player: SoundPlayer, private readonly volume = 0.09) {
    const { context } = player;
    this.tone = new OscillatorNode(context, { type: 'sawtooth', frequency: LOW / 2 });
    this.wail = new OscillatorNode(context, { frequency: 1 / WAIL });
    this.depth = new GainNode(context, { gain: 0 });
    this.level = new GainNode(context, { gain: 0 });
    const horn = new BiquadFilterNode(context, { type: 'bandpass', frequency: 700, Q: 0.6 });
    this.wail.connect(this.depth).connect(this.tone.frequency);
    this.tone.connect(horn).connect(this.level).connect(player.output);
    this.tone.start();
    this.wail.start();
  }

  set on(on: boolean) {
    const now = this.level.context.currentTime;
    const slow = on ? 1 : 1.6; // seconds or so to wind up or down
    this.tone.frequency.setTargetAtTime(on ? (LOW + HIGH) / 2 : LOW / 2, now, slow);
    this.depth.gain.setTargetAtTime(on ? (HIGH - LOW) / 2 : 0, now, slow);
    this.level.gain.setTargetAtTime(on ? this.volume : 0, now, on ? 0.4 : 1);
  }

  dispose(): void {
    this.tone.stop();
    this.wail.stop();
    this.level.disconnect();
  }
}
