import type { Mechanism } from './weapons';

/** What the player wants to do with the weapon in hand. */
export interface Wishes {
  /** Up and ready, or lowered out of sight. */
  raised: boolean;
  aim: boolean;
  trigger: boolean;
}

/** Seconds each move takes. */
export interface Timing {
  raise: number;
  aim: number;
  reload: number;
  /** Working the bolt. Only for weapons that need it. */
  cycle?: number;
}

const FINGER = 0.09; // seconds from beside the guard to pulled
/** How far the finger must be for a shot: 1 is pulled. */
const FIRES = 0.95;
/** Seconds between a shot and working the bolt. */
const AFTER_SHOT = 0.3;

/**
 * Decides what the hands do with a weapon: one move at a time, each finished or turned back
 * before the next, so the arms never jump. Knows nothing about models or drawing.
 */
export class Handling {
  /** 0 is lowered, 1 is up. */
  raised = 0;
  /** 0 is held ready, 1 is looking along the sights. */
  aimed = 0;
  /** Seconds into reloading. */
  reloading: number | undefined;
  /** Seconds into working the bolt. */
  cycling: number | undefined;
  /** The bolt must be worked before it can fire again. */
  private spent = false;
  /** The trigger finger: 0 is outside the guard, 0.5 on the trigger, 1 pulled. */
  finger = 0;
  rounds: number;
  /** Seconds since the last shot. */
  sinceShot = Infinity;
  /** The trigger clicked on an empty weapon during the last update. */
  clicked = false;
  /** The last round went while the trigger was held, and it has been held since. */
  private ranDry = false;
  private reloadWanted = false;
  private wasPulled = false;
  /** A pull of the trigger that hasn't fired yet, so that a quick tap isn't lost. */
  private pulled = false;

  constructor(private readonly timing: Timing, private readonly mechanism: Mechanism) {
    this.rounds = mechanism.rounds;
  }

  /** Reloads as soon as the hands are free. Ignored with a full magazine. */
  reload(): void {
    if (this.reloading === undefined && this.rounds < this.mechanism.rounds) this.reloadWanted = true;
  }

  /** Out of the hands at once. It keeps its rounds. */
  putAway(): void {
    this.raised = this.aimed = this.finger = 0;
    this.reloading = this.cycling = undefined;
    this.reloadWanted = this.pulled = this.ranDry = false;
  }

  /** Returns the number of shots fired in this time. */
  update(delta: number, wishes: Wishes): number {
    if (this.reloading !== undefined) {
      this.reloading += delta;
      if (this.reloading >= this.timing.reload) {
        this.reloading = undefined;
        this.rounds = this.mechanism.rounds;
        this.spent = false;
      }
    }
    if (this.cycling !== undefined) {
      this.cycling += delta;
      if (this.cycling >= (this.timing.cycle ?? 0)) {
        this.cycling = undefined;
        this.spent = false;
      }
    }
    if (!wishes.raised) this.reloadWanted = false;
    const busy = this.reloading !== undefined || this.cycling !== undefined;
    // Not with nothing left to load: then the reload does it. And first the shot must be seen to land.
    const mustCycle = this.spent && this.rounds > 0 && this.sinceShot > AFTER_SHOT;
    const step = (value: number, up: boolean, seconds: number) =>
      Math.min(Math.max(value + (up ? delta : -delta) / seconds, 0), 1);
    // Down only from the ready pose, and up into it, as that is where the moves meet.
    if (!busy) {
      if (this.raised === 1) this.aimed = step(this.aimed, wishes.aim && this.mechanism.fire !== 'none' && wishes.raised && !this.reloadWanted && !mustCycle, this.timing.aim);
      if (this.aimed === 0) this.raised = step(this.raised, wishes.raised, this.timing.raise);
      if (this.reloadWanted && this.raised === 1 && this.aimed === 0) {
        this.reloadWanted = false;
        this.reloading = 0;
      } else if (mustCycle && this.raised === 1 && this.aimed === 0) this.cycling = 0;
    }

    const free = this.mechanism.fire !== 'none' && this.reloading === undefined && this.cycling === undefined && (!this.spent || this.rounds === 0) && !this.reloadWanted && this.raised === 1 && wishes.raised;
    if (wishes.trigger && !this.wasPulled) this.pulled = true;
    this.wasPulled = wishes.trigger;
    if (!free) this.pulled = false;
    if (!free || !wishes.trigger) this.ranDry = false;
    const goal = !free ? 0 : wishes.trigger || this.pulled ? 1 : this.aimed > 0 ? 0.5 : 0;
    const reach = delta / FINGER;
    this.finger += Math.min(Math.max(goal - this.finger, -reach), reach);

    const between = 60 / this.mechanism.rate;
    let shots = 0;
    this.sinceShot += delta;
    this.clicked = false;
    const held = wishes.trigger && this.mechanism.fire === 'auto';
    if (free && this.finger >= FIRES) {
      if (this.rounds === 0 && (this.pulled || (this.ranDry && this.sinceShot >= between))) {
        this.clicked = true;
        this.pulled = this.ranDry = false;
      }
      // A slow picture can hold more than one shot. Time left over counts towards the next one.
      while (!this.spent && (held || this.pulled) && this.rounds > 0 && this.sinceShot >= between) {
        this.pulled = false;
        this.sinceShot = this.sinceShot > between + delta ? 0 : this.sinceShot - between;
        this.rounds--;
        this.spent = this.mechanism.fire === 'bolt';
        this.ranDry = held && this.rounds === 0;
        shots++;
      }
    }
    return shots;
  }
}
