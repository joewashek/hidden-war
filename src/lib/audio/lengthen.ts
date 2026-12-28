/**
 * Makes a longer sound from a short one of steady noise, such as a hiss, by overlapping random parts of it. Looped by
 * itself, a clip of half a second would be heard to repeat.
 */
export function lengthen(channel: Float32Array, sampleRate: number, seconds: number, random = Math.random): Float32Array<ArrayBuffer> {
  const sound = new Float32Array(Math.round(seconds * sampleRate));
  const part = Math.min(Math.round(0.24 * sampleRate), channel.length);
  const half = Math.floor(part / 2);
  for (let start = -half; start < sound.length; start += half) {
    const from = Math.floor(random() * (channel.length - part));
    for (let i = 0; i < half * 2; i++) {
      const at = start + i;
      // Halves overlap with sine and cosine, which keeps unrelated sounds equally loud
      if (at >= 0 && at < sound.length) sound[at]! += channel[from + i]! * Math.sin((i / (half * 2)) * Math.PI);
    }
  }
  return sound;
}
