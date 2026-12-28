import { existsSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { SoundPlayer } from '@lib/audio/SoundPlayer';
import { PlayerSteps, stepStyle } from './steps';

test('going lower and slower is quieter', () => {
  const loud = [stepStyle('land', 'standing', 0), stepStyle('step', 'standing', 6), stepStyle('step', 'standing', 3), stepStyle('step', 'crouching', 1.5), stepStyle('step', 'prone', 0.7)].map((style) => style.volume);
  expect(loud).toEqual([...loud].sort((a, b) => b - a));
});

test('every surface has its own recordings, and they exist', async () => {
  const played: string[] = [];
  const sounds = {
    load: async (url: string) => {
      expect(existsSync(`public/${url}`), url).toBe(true);
      return url;
    },
    play: (sound: unknown) => played.push(sound as string),
  } as unknown as SoundPlayer;
  const steps = await PlayerSteps.load(sounds);
  for (let i = 0; i < 6; i++) steps.play('snow', 'step', 'standing', 3);
  expect(played.every((url) => url.includes('snow'))).toBe(true);
  expect(new Set(played).size).toBeGreaterThan(1);
  steps.play('wet', 'step', 'standing', 3);
  expect(played.at(-1)).toContain('water');
  for (const surface of ['concrete', 'metal', 'wood'] as const) {
    steps.play(surface, 'step', 'standing', 3);
    expect(played.at(-1)).toContain(surface);
  }
});
