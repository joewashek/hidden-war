import type { PlayOptions } from './SoundPlayer';

/** How a step sounds. Softer steps are quieter and duller. */
export interface StepStyle {
  volume: number;
  rate?: number;
  lowpass?: number;
}

/**
 * Makes a stream of varied steps from only a few recordings: every step differs a
 * little in pitch, loudness and tone, and left and right feet differ slightly.
 */
export class FootstepSound {
  private left = false;
  private last = -1;

  constructor(private readonly recordings: number, private readonly random: () => number = Math.random) {}

  /** Which recording to play next, and how. */
  next({ volume, rate = 1, lowpass = 14000 }: StepStyle): PlayOptions & { recording: number } {
    this.left = !this.left;
    const vary = (amount: number) => 1 + (this.random() * 2 - 1) * amount;
    // Never the same recording twice in a row, if there is a choice.
    const choices = this.recordings > 1 && this.last >= 0 ? this.recordings - 1 : this.recordings;
    let recording = Math.floor(this.random() * choices);
    if (choices < this.recordings && recording >= this.last) recording++;
    this.last = recording;
    return {
      recording,
      volume: volume * vary(0.15),
      rate: rate * vary(0.08) * (this.left ? 0.97 : 1.03),
      lowpass: lowpass * vary(0.25),
    };
  }
}
