import { Alarm, type AlarmSettings, type GuardView } from './Alarm';

export type RaidTask = 'door' | 'charge' | 'fuse';
const TASKS: readonly RaidTask[] = ['door', 'charge', 'fuse'];

export interface RaidOptions<Task extends string> {
  /** What has to be done, in order. The last one sets off the fuse. Default: door, charge, fuse. */
  tasks?: readonly Task[];
  /** After the blast the player still has to get away: call `escaped`. */
  escape?: boolean;
  alarm?: AlarmSettings;
}

const AFTER_BLAST = 5; // seconds to look at it before it counts as done

/** The rules of a raid: such as force the door, place the charge, light the fuse, get clear. */
export class Raid<Task extends string = RaidTask> {
  outcome: 'playing' | 'won' | 'caught' | 'shot' | 'fell' | 'blown up' = 'playing';
  /** Seconds since the start. */
  time = 0;
  readonly alarm: Alarm;
  private readonly finished = new Set<Task>();
  private readonly order: readonly Task[];
  private readonly mustEscape: boolean;
  private sinceBlast = -1;

  constructor({ tasks, escape = false, alarm }: RaidOptions<Task> = {}) {
    this.order = tasks ?? (TASKS as readonly string[] as readonly Task[]);
    this.mustEscape = escape;
    this.alarm = new Alarm(alarm);
  }

  /** What has to be done now. Nothing once the fuse burns. */
  get next(): Task | undefined {
    return this.order.find((task) => !this.finished.has(task));
  }

  get blasted(): boolean {
    return this.sinceBlast >= 0;
  }

  /** Marks a task, and those before it, as done. */
  done(task: Task): void {
    for (const one of this.order.slice(0, this.order.indexOf(task) + 1)) this.finished.add(one);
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

  /** The player got away. Counts once the charge has gone off. */
  escaped(): void {
    if (this.outcome === 'playing' && this.blasted) this.outcome = 'won';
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
    if (!this.mustEscape && this.sinceBlast >= AFTER_BLAST) this.outcome = 'won';
  }
}
