import type { SentryState } from '@lib/stealth/Sentry';

export interface AlarmSettings {
  /** Seconds between a guard being certain and the alarm going off. */
  alarmDelay: number;
  /** Seconds the alarm goes on after every guard has given up. */
  alarmLinger: number;
  /** Metres at which a guard who sees you has caught you. */
  catchDistance: number;
}

export const DEFAULT_ALARM: AlarmSettings = { alarmDelay: 1.5, alarmLinger: 6, catchDistance: 1.6 };

/** What a guard makes of the player now. */
export interface GuardView {
  state: SentryState;
  sees: boolean;
  distance: number;
}

const CATCH_TIME = 0.4; // long enough that brushing past at speed isn't the end

/** Watches the guards: whether they have raised the alarm, and whether one has caught the player. */
export class Alarm {
  on = false;
  /** How often it has gone off. */
  times = 0;
  caught = false;
  private certainFor = 0;
  private calmFor = 0;
  private heldFor = 0;

  constructor(private readonly settings: AlarmSettings = DEFAULT_ALARM) {}

  update(delta: number, guards: readonly GuardView[]): void {
    if (this.caught) return;
    const { settings } = this;
    const held = guards.some(({ state, sees, distance }) => state === 'alert' && sees && distance <= settings.catchDistance);
    this.heldFor = held ? this.heldFor + delta : 0;
    if (this.heldFor >= CATCH_TIME) {
      this.raise();
      this.caught = true;
      return;
    }
    this.certainFor = guards.some(({ state }) => state === 'alert') ? this.certainFor + delta : 0;
    this.calmFor = guards.every(({ state }) => state === 'calm') ? this.calmFor + delta : 0;
    if (this.certainFor >= settings.alarmDelay) this.raise();
    else if (this.on && this.calmFor >= settings.alarmLinger) this.on = false;
  }

  private raise(): void {
    if (this.on) return;
    this.on = true;
    this.times++;
  }
}
