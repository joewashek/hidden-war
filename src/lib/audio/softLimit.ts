const KNEE = 0.75;

/** Leaves samples up to 0.75 as they are, and squeezes anything louder so that it never passes 1, where it would crackle. */
export function softLimit(value: number): number {
  const size = Math.abs(value);
  if (size <= KNEE) return value;
  return Math.sign(value) * (KNEE + (1 - KNEE) * Math.tanh((size - KNEE) / (1 - KNEE)));
}
