const WINDOW = 0.2; // seconds; roughly how long the ear takes to judge loudness
const TARGET = 0.12;
const MAX_PEAK = 1.25; // over 1 is fine here, as sounds are played below full volume

/**
 * How much to amplify a recording to reach a common loudness. Goes by the loudest
 * fifth of a second, not the highest peak, because one sharp click has a high peak
 * without sounding loud.
 */
export function levelGain(channels: readonly Float32Array[], sampleRate: number): number {
  let loudest = 0;
  let peak = 0;
  for (const channel of channels) {
    const size = Math.min(Math.round(WINDOW * sampleRate), channel.length);
    let energy = 0;
    for (let i = 0; i < channel.length; i++) {
      energy += channel[i]! ** 2;
      if (i >= size) energy -= channel[i - size]! ** 2;
      loudest = Math.max(loudest, energy / size);
      peak = Math.max(peak, Math.abs(channel[i]!));
    }
  }
  return peak === 0 ? 1 : Math.min(TARGET / Math.sqrt(loudest), MAX_PEAK / peak);
}
