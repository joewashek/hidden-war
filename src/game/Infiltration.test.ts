import { expect, test } from 'vitest';
import { Infiltration, type InfiltrationInput } from './Infiltration';

const DT = 1 / 60;
const unnoticed: InfiltrationInput = {
  atDoor: false, forcing: false, guard: { state: 'calm', sees: false, distance: 20 },
};
const spotted: InfiltrationInput = { ...unnoticed, guard: { state: 'alert', sees: true, distance: 10 } };
const run = (game: Infiltration, seconds: number, input: InfiltrationInput) => {
  for (let i = 0; i < Math.round(seconds / DT); i++) game.update(DT, input);
};

test('holding the key at the door for long enough wins', () => {
  const game = new Infiltration();
  run(game, 2.8, { ...unnoticed, atDoor: true, forcing: true });
  expect(game.outcome).toBe('playing');
  run(game, 0.3, { ...unnoticed, atDoor: true, forcing: true });
  expect(game.outcome).toBe('won');
  expect(game.alarms).toBe(0);
});

test('the door only gives way at the door, and letting go starts over', () => {
  const game = new Infiltration();
  run(game, 5, { ...unnoticed, forcing: true });
  expect(game.progress).toBe(0);
  run(game, 2, { ...unnoticed, atDoor: true, forcing: true });
  run(game, DT, { ...unnoticed, atDoor: true });
  run(game, 2, { ...unnoticed, atDoor: true, forcing: true });
  expect(game.outcome).toBe('playing');
});

test('being spotted raises the alarm after a moment, a mere suspicion never does', () => {
  const game = new Infiltration();
  run(game, 20, { ...spotted, guard: { state: 'suspicious', sees: true, distance: 5 } });
  run(game, 1.4, spotted);
  expect(game.alarm).toBe(false);
  run(game, 0.2, spotted);
  expect(game.alarm).toBe(true);
  expect(game.outcome).toBe('playing');
});

test('the door is out of reach during an alarm, which ends once the guard gives up', () => {
  const game = new Infiltration();
  run(game, 2, spotted);
  run(game, 10, { ...unnoticed, atDoor: true, forcing: true, guard: { state: 'searching', sees: false, distance: 20 } });
  expect(game.outcome).toBe('playing');
  expect(game.alarm).toBe(true);
  run(game, 6.1, unnoticed);
  expect(game.alarm).toBe(false);
  run(game, 3.1, { ...unnoticed, atDoor: true, forcing: true });
  expect(game.outcome).toBe('won');
  expect(game.alarms).toBe(1);
});

test('a guard who reaches you while he sees you has caught you', () => {
  const close = (state: 'alert' | 'calm', sees: boolean) => {
    const game = new Infiltration();
    run(game, 1, { ...unnoticed, guard: { state, sees, distance: 1.4 } });
    return game.outcome;
  };
  expect(close('alert', true)).toBe('caught');
  expect(close('alert', false)).toBe('playing');
  expect(close('calm', false)).toBe('playing'); // right behind his back
});
