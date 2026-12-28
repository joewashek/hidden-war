import type { CharacterMotor } from '@lib/player/CharacterMotor';
import type { Health } from './Health';

/** Metres of falling that cause one wound, two and three: about 10, 20 and 30 feet. Three kill. */
export const FALL_WOUNDS: readonly number[] = [3, 6, 9];

export function woundsFrom(metres: number): number {
  return FALL_WOUNDS.filter((least) => metres >= least).length;
}

/** How much louder a landing sounds after a fall: 1 for a small hop. */
export function landingVolume(metres: number): number {
  return 1 + Math.min(Math.max(metres - 1, 0), 8) / 4;
}

/** Hurts the player when they fall: on landing, or on the way when they tumble down a cliff face. */
export class Falls {
  /** Wounds the present fall has already caused, so that one long fall doesn't count twice. */
  private caused = 0;
  private before = 0;

  constructor(private readonly motor: Pick<CharacterMotor, 'fallen' | 'state'>, private readonly health: Health) {}

  /** Call every frame, after the player has moved. Returns how many wounds were added. */
  update(): number {
    const { fallen, state } = this.motor;
    if (fallen < this.before) this.caused = 0; // a new fall
    this.before = fallen;
    // Nothing hurts until they hit something
    if (state === 'airborne') return 0;
    const wounds = woundsFrom(fallen);
    const more = Math.max(wounds - this.caused, 0);
    this.caused = wounds;
    for (let i = 0; i < more; i++) this.health.hurt();
    return more;
  }
}
