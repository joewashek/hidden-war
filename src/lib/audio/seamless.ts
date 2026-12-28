export interface SeamlessOptions {
  /** Seconds to drop from the start, such as a fade-in. */
  trimStart?: number;
  /** Seconds to drop from the end, such as a fade-out. */
  trimEnd?: number;
  /** Seconds over which the end is blended into the start. */
  blend?: number;
}

/** Turns one channel of steady noise, such as wind, into one that loops without a join. */
export function seamless(
  channel: Float32Array, sampleRate: number, { trimStart = 0, trimEnd = 0, blend = 4 }: SeamlessOptions = {},
): Float32Array<ArrayBuffer> {
  const samples = (seconds: number) => Math.round(seconds * sampleRate);
  const kept = channel.subarray(samples(trimStart), channel.length - samples(trimEnd));
  const overlap = Math.min(samples(blend), Math.floor(kept.length / 2));
  const loop = new Float32Array(kept.length - overlap);
  loop.set(kept.subarray(0, loop.length));
  for (let i = 0; i < overlap; i++) {
    // Sine and cosine keep the loudness even while two unrelated sounds overlap.
    const t = ((i / overlap) * Math.PI) / 2;
    loop[i] = kept[i]! * Math.sin(t) + kept[loop.length + i]! * Math.cos(t);
  }
  return loop;
}
