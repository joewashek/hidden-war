import { Alarm, type AlarmSettings, type GuardView } from './Alarm';

export type RaidTask = 'door' | 'charge' | 'fuse';
const ORDER: readonly RaidTask[] = ['door', 'charge', 'fuse'];
const AFTER_BLAST = 5; // seconds to look at it before it counts as done

/** The rules of a raid: force the door, place the charge, light the fuse, get clear. */
export class Raid {
  outcome: 'playing' | 'won' | 'caught' | 'shot' | 'fell' | 'blown up' = 'playing';
  /** Seconds since the start. */
  time = 0;
  readonly alarm: Alarm;
  private readonly finished = new Set<RaidTask>();
  private sinceBlast = -1;

  constructor(settings?: AlarmSettings) {
    this.alarm = new Alarm(settings);
  }

  /** What has to be done now. Nothing once the fuse burns. */
  get next(): RaidTask | undefined {
    return ORDER.find((task) => !this.finished.has(task));
  }

  get blasted(): boolean {
    return this.sinceBlast >= 0;
  }

  /** Marks a task, and those before it, as done. */
  done(task: RaidTask): void {
    for (const one of ORDER.slice(0, ORDER.indexOf(task) + 1)) this.finished.add(one);
  }

  /** The charge went off. `clear` is whether the player was far enough away. */
  blast(clear: boolean): void {
    if (this.outcome !== 'playing') return;
    this.sinceBlast = 0;
    if (!clear) this.outcome = 'blown up';
  }

  /** The player was hit once too often. */
  shot(): void {
    if (this.outcome === 'playing') this.outcome = 'shot';
  }

  /** The player fell to their death. */
  fell(): void {
    if (this.outcome === 'playing') this.outcome = 'fell';
  }

  update(delta: number, guards: readonly GuardView[]): void {
    if (this.outcome !== 'playing') return;
    this.time += delta;
    this.alarm.update(delta, guards);
    if (this.alarm.caught) {
      this.outcome = 'caught';
      return;
    }
    if (!this.blasted) return;
    this.sinceBlast += delta;
    if (this.sinceBlast >= AFTER_BLAST) this.outcome = 'won';
  }
}
