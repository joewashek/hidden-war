import type { FirstPersonController } from '@lib/player/FirstPersonController';
import { HurtFlash } from '@lib/ui/HurtFlash';
import type { WalkMode } from '@playground/WalkMode';
import { Falls } from '../../game/player/Falls';
import { Health } from '../../game/player/Health';

/** Makes falls hurt in a scene that is only for walking around. Enter starts again from the same place. */
export class FallRisk {
  private readonly health = new Health();
  private readonly falls: Falls;
  private readonly hurt: HurtFlash;
  private readonly keys = new AbortController();
  private restart = () => {};

  constructor(canvas: HTMLCanvasElement, private readonly player: FirstPersonController, private readonly walk: WalkMode) {
    this.falls = new Falls(player.motor, this.health);
    this.hurt = new HurtFlash(canvas);
    window.addEventListener('keydown', (event) => {
      if (event.code === 'Enter' && !event.repeat && player.locked && walk.active) this.restart();
    }, { signal: this.keys.signal });
  }

  /** For the text at the bottom of the screen. */
  get status(): string {
    const { wounds, most } = this.health;
    return wounds ? ` · WOUNDED ${wounds} of ${most}` : '';
  }

  /** Call when a walk starts, with what starts it again. */
  begin(restart: () => void): void {
    this.restart = restart;
    this.heal();
  }

  /** Call after the walk has been updated. */
  update(delta: number): void {
    const { health, hurt, walk } = this;
    if (walk.active) {
      if (this.falls.update()) {
        hurt.hit();
        hurt.lasting = (health.wounds / health.most) * 0.6;
        this.player.turn(-0.06, (Math.random() - 0.5) * 0.12);
      }
      walk.frozen = health.down;
      walk.message = health.down ? 'The fall killed you\nPress Enter to go again' : '';
    } else if (health.wounds) this.heal();
    hurt.update(delta);
  }

  dispose(): void {
    this.keys.abort();
    this.hurt.dispose();
  }

  private heal(): void {
    this.health.reset();
    this.hurt.clear();
  }
}
