import { Alarm, DEFAULT_ALARM, type AlarmSettings, type GuardView } from './Alarm';

export interface InfiltrationSettings extends AlarmSettings {
  /** Seconds of holding the key to force the door. */
  forceTime: number;
}

export const DEFAULT_INFILTRATION: InfiltrationSettings = {
  forceTime: 3,
  ...DEFAULT_ALARM,
};

export interface InfiltrationInput {
  atDoor: boolean;
  /** The player is holding the key. */
  forcing: boolean;
  guard: GuardView;
}

/** The rules of the mission: get through the door without being caught. */
export class Infiltration {
  outcome: 'playing' | 'won' | 'caught' = 'playing';
  /** How far the door has been forced, 0 to 1. */
  progress = 0;
  /** Seconds since the start. */
  time = 0;

  private readonly watch: Alarm;

  constructor(readonly settings: InfiltrationSettings = { ...DEFAULT_INFILTRATION }) {
    this.watch = new Alarm(settings);
  }

  get alarm(): boolean {
    return this.watch.on;
  }

  /** How often the alarm has gone off. */
  get alarms(): number {
    return this.watch.times;
  }

  /** True while the player is actually working on the door. */
  get working(): boolean {
    return this.outcome === 'playing' && this.progress > 0;
  }

  update(delta: number, { atDoor, forcing, guard }: InfiltrationInput): void {
    if (this.outcome !== 'playing') return;
    const { settings } = this;
    this.time += delta;

    this.watch.update(delta, [guard]);
    if (this.watch.caught) {
      this.outcome = 'caught';
      return;
    }

    // Letting go means starting over.
    this.progress = atDoor && forcing && !this.alarm ? this.progress + delta / settings.forceTime : 0;
    if (this.progress >= 1) {
      this.progress = 1;
      this.outcome = 'won';
    }
  }
}
