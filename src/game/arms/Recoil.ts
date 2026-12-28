import type { RecoilSettings, SpreadSettings } from './weapons';

const DEG = Math.PI / 180;
/** How quickly a kick reaches the view, and how quickly part of it comes back, per second. */
const KICK_RATE = 28;
const SETTLE_RATE = 5;

/**
 * What firing does to the player's aim. Every shot pushes the view up and aside for good, apart
 * from a small part that settles by itself, so the player has to pull it back down. The longer the
 * burst, the harder each shot kicks and the wider it lands. Knows nothing about models or drawing.
 */
export class Recoil {
  /** 0 is steady, 1 is a weapon out of control. */
  heat = 0;
  private sinceShot = Infinity;
  /** Radians still to be passed on to the view. */
  private up = 0;
  private left = 0;
  /** Radians of climb that will settle by itself. */
  private owed = 0;

  constructor(
    private readonly recoil: RecoilSettings,
    private readonly spread: SpreadSettings,
    private readonly random: () => number = Math.random,
  ) {}

  /** `aimed` is 0 from the hip to 1 at the shoulder. */
  shoot(aimed: number): void {
    const { climb, drift, wander, hotter, fromHip, tiring, settles } = this.recoil;
    const force = DEG * (1 + (hotter - 1) * this.heat) * (fromHip + (1 - fromHip) * aimed);
    const up = climb * force * (0.85 + this.random() * 0.3);
    this.up += up;
    this.owed += up * settles;
    this.left -= (drift + (this.random() * 2 - 1) * wander) * force;
    this.heat = Math.min(this.heat + tiring, 1);
    this.sinceShot = 0;
  }

  /** Half the angle of the cone the next shot lands in, in radians. `moving` is 0 to 1. */
  cone(aimed: number, moving: number): number {
    const { hip, aimed: steady, hot, moving: walking } = this.spread;
    return DEG * (hip + (steady - hip) * aimed + hot * this.heat + walking * moving);
  }

  /**
   * Radians to turn the view by now. `pulledDown` is how far the player has lowered it since last
   * time; that counts towards what would settle, or their aim would end up too low.
   */
  update(delta: number, pulledDown = 0): { up: number; left: number } {
    this.sinceShot += delta;
    if (this.sinceShot > this.recoil.pause) this.heat = Math.max(this.heat - delta / this.recoil.calms, 0);
    this.owed = Math.max(this.owed - Math.max(pulledDown, 0), 0);
    const share = 1 - Math.exp(-KICK_RATE * delta);
    const up = this.up * share;
    const left = this.left * share;
    this.up -= up;
    this.left -= left;
    const back = this.sinceShot > this.recoil.pause ? this.owed * (1 - Math.exp(-SETTLE_RATE * delta)) : 0;
    this.owed -= back;
    return { up: up - back, left };
  }
}
