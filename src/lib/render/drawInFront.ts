import { Mesh, Sprite, type Object3D, type WebGLRenderer } from 'three';

/** The part of the depth buffer kept for things in front. The world still uses all of it. */
const NEAREST = 0.05;

/**
 * Draws an object, such as what the player holds, in front of the world however deep it
 * sticks into a wall. It stays in the scene, so it takes the same light and shadow, and its
 * own parts still hide each other. While `active` returns false, it is drawn among the
 * world like anything else. For WebGLRenderer without a reversed depth buffer.
 */
export function drawInFront(root: Object3D, active: () => boolean = () => true): void {
  const squeeze = (renderer: WebGLRenderer) => renderer.getContext().depthRange(0, active() ? NEAREST : 1);
  const restore = (renderer: WebGLRenderer) => renderer.getContext().depthRange(0, 1);
  root.traverse((object) => {
    if (!(object instanceof Mesh || object instanceof Sprite)) return;
    object.onBeforeRender = squeeze;
    object.onAfterRender = restore;
  });
}
