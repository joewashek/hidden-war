import type { Vector3 } from 'three';
import type { FirstPersonController } from '@lib/player/FirstPersonController';
import type { SceneContext } from './defineScene';

const HELP = 'Click to take control\nWASD move · Shift run · Q crouch · C prone · Space jump or stand · Esc release mouse';

/** Lets a demo scene switch between the orbit camera and walking around. */
export class WalkMode {
  /** Stops the player from moving or looking, such as when the game is over. */
  frozen = false;
  private walking = false;
  private readonly banner = document.createElement('div');
  private readonly hud = document.createElement('div');
  private readonly orbitNear: number;
  private readonly canvas: HTMLCanvasElement;
  private readonly relock = () => {
    if (this.walking && !this.player.locked) void this.player.lock();
  };

  constructor(
    private readonly ctx: SceneContext,
    private readonly player: FirstPersonController,
    /** Text shown at the bottom of the screen while walking. */
    private readonly status: () => string,
  ) {
    this.canvas = ctx.renderer.domElement;
    this.orbitNear = ctx.camera.near;
    this.hud.className = 'hud';
    this.hud.hidden = true;
    this.banner.className = 'hud banner';
    this.banner.hidden = true;
    this.canvas.after(this.hud, this.banner);
    this.canvas.addEventListener('click', this.relock);
  }

  /** Large text in the middle of the screen. Empty hides it. */
  set message(text: string) {
    this.banner.textContent = text;
    this.banner.hidden = !this.walking || text === '';
  }

  get active(): boolean {
    return this.walking;
  }

  /** Call from a click, so the browser allows the mouse to be captured. */
  start(x: number, z: number, lookAt: Vector3): void {
    this.setWalking(true);
    this.player.place(x, z, lookAt);
    void this.player.lock();
  }

  /** Back to the orbit camera. */
  stop(): void {
    this.setWalking(false);
    this.player.unlock();
  }

  update(delta: number): void {
    if (!this.walking) return;
    if (!this.frozen) this.player.update(delta);
    this.hud.textContent = this.player.locked ? this.status() : HELP;
  }

  dispose(): void {
    this.canvas.removeEventListener('click', this.relock);
    this.player.dispose();
    this.hud.remove();
    this.banner.remove();
  }

  private setWalking(walking: boolean): void {
    this.walking = walking;
    this.frozen = false;
    this.message = '';
    this.hud.hidden = !walking;
    this.ctx.controls.enabled = !walking;
    // Close enough to see the ground when prone, coarser for distant views.
    this.ctx.camera.near = walking ? 0.1 : this.orbitNear;
    this.ctx.camera.updateProjectionMatrix();
  }
}
