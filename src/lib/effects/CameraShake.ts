import type { Camera } from 'three';

/** Shakes the view after a blow. Only turns the camera, so nothing can end up inside a wall. */
export class CameraShake {
  private strength = 0;
  private time = 0;

  /** `strength` of 1 is about the most a player can bear. */
  add(strength: number): void {
    this.strength = Math.min(Math.max(this.strength, strength), 1);
  }

  /** Call after the camera got its place for this frame. */
  apply(camera: Camera, delta: number): void {
    if (this.strength < 0.002) return;
    this.time += delta;
    const t = this.time;
    const size = this.strength * 0.055; // radians
    camera.rotateX(size * (Math.sin(t * 43) + 0.5 * Math.sin(t * 71 + 1)));
    camera.rotateY(size * 0.7 * (Math.sin(t * 37 + 2) + 0.5 * Math.sin(t * 83)));
    camera.rotateZ(size * 0.8 * Math.sin(t * 29 + 4));
    this.strength *= Math.exp(-3.2 * delta);
  }
}
