import type { SentryState } from '@lib/stealth/Sentry';

/** Metres per second, and seconds per two steps, that tools/models/soldier-moves.py was made for. */
export const GAITS = { walk: { speed: 1.25, period: 1 }, run: { speed: 3.4, period: 0.667 } } as const;
export type Move =
  | 'legs-stand' | 'legs-brace' | 'legs-turn' | 'legs-walk' | 'legs-run'
  | 'body-calm' | 'body-walk' | 'body-run' | 'body-suspicious' | 'body-alert' | 'body-search'
  | 'body-ready' | 'body-port' | 'body-aim' | 'body-fire' | 'body-unsling' | 'body-reload'
  | 'caught' | 'fall-back' | 'fall-front' | 'fall-side';

/** Knocked onto his back, down on his face, or folding onto his left side. */
export type Fall = 'back' | 'front' | 'side';

/** What he does with his rifle. While it is slung, his mood decides how he holds himself. */
export type Hold = 'slung' | 'unsling' | 'ready' | 'aim' | 'fire' | 'reload';

const ease = (value: number, low: number, high: number) => {
  const t = Math.min(Math.max((value - low) / (high - low), 0), 1);
  return t * t * (3 - 2 * t);
};

/** 0 is walking, 1 is running. */
export const running = (speed: number) => ease(speed, 1.8, 2.8);

/** Double steps per second, so that the feet cover the ground at exactly this speed. */
export function stepRate(speed: number): number {
  const rate = ({ speed: made, period }: { speed: number; period: number }) => speed / (made * period);
  const run = running(speed);
  return rate(GAITS.walk) * (1 - run) + rate(GAITS.run) * run;
}

/** How much of each animation to play. The legs add up to 1, and so does the upper body. */
export function mixMoves(speed: number, turning: number, mood: SentryState, hold: Hold = 'slung'): Partial<Record<Move, number>> {
  const moving = ease(speed, 0.05, 0.5);
  const run = running(speed);
  const step = ease(Math.abs(turning), 0.3, 1);
  // To shoot he sets his feet apart.
  const braced = hold === 'aim' || hold === 'fire' ? 1 : 0;
  const still = (1 - moving) * (1 - step);
  const legs = {
    'legs-stand': still * (1 - braced), 'legs-brace': still * braced, 'legs-turn': (1 - moving) * step,
    'legs-walk': moving * (1 - run), 'legs-run': moving * run,
  };
  if (hold === 'unsling' || hold === 'fire' || hold === 'reload') return { ...legs, [`body-${hold}`]: 1 };
  // He can aim or keep the rifle ready while walking, but not while running.
  if (hold !== 'slung') return { ...legs, [`body-${hold}`]: 1 - moving * run, 'body-port': moving * run };
  if (mood === 'calm') return { ...legs, 'body-calm': 1 - moving, 'body-walk': moving * (1 - run), 'body-run': moving * run };
  const pose = ({ suspicious: 'body-suspicious', alert: 'body-alert', searching: 'body-search' } as const)[mood];
  return { ...legs, [pose]: 1 - moving * run, 'body-run': moving * run };
}

/** How he goes down. `push` is the way the blow drives him, as seen by him: x to his left, z forwards. */
export function chooseFall(push: { x: number; z: number }, rifleOnBack: boolean): Fall {
  if (push.z > 0 && push.z >= Math.abs(push.x)) return 'front';
  // Not onto his back with a rifle there, and only his left side has a movement of its own.
  if (push.x > Math.abs(push.z) || rifleOnBack) return 'side';
  return 'back';
}
