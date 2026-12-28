import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { afterEach, expect, test, vi } from 'vitest';
import type { PlayOptions, SoundPlayer } from '@lib/audio/SoundPlayer';
import { HitSounds } from './HitSounds';

afterEach(() => vi.restoreAllMocks());

/** Hit sounds whose chances all come out as `random`, and what they play. */
async function setUp(random: number) {
  vi.spyOn(Math, 'random').mockReturnValue(random);
  const played: { url: string; options: PlayOptions }[] = [];
  const sounds = {
    load: async (url: string) => {
      expect(existsSync(`public/${url}`), url).toBe(true);
      return url;
    },
    play: (url: unknown, options: PlayOptions) => played.push({ url: url as string, options }),
  } as unknown as SoundPlayer;
  return { hits: await HitSounds.load(sounds), played };
}

test('everything a bullet can hit has its own recordings, heard later from farther away', async () => {
  const { hits, played } = await setUp(0.99);
  for (const what of ['concrete', 'metal', 'wood', 'snow', 'man'] as const) {
    hits.play(what, new Vector3(), 34);
    expect(played.at(-1)!.url).toContain(`hit-${what}-`);
  }
  expect(played).toHaveLength(5);
  expect(played[0]!.options.delay).toBeCloseTo(0.1);
});

test('bullets only whine away from hard things, and only now and then', async () => {
  const { hits, played } = await setUp(0);
  const whines = (what: Parameters<HitSounds['play']>[0]) => {
    played.length = 0;
    hits.play(what, new Vector3(), 10);
    return played.some(({ url }) => url.includes('ricochet'));
  };
  expect((['concrete', 'metal', 'wood', 'snow', 'man'] as const).filter(whines)).toEqual(['concrete', 'metal']);
});
