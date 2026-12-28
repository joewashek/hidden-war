import type GUI from 'lil-gui';
import type { PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import type { FinalPicture } from '@lib/render/FinalPicture';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/** Fresh for every scene, except the renderer and the final picture, which are shared. */
export interface SceneContext {
  scene: Scene;
  camera: PerspectiveCamera;
  renderer: WebGLRenderer;
  controls: OrbitControls;
  gui: GUI;
  /** Colour, glow and grain of the finished picture. */
  picture: FinalPicture;
}

export interface SceneInstance {
  /** Called every frame, in seconds. */
  update?(delta: number, elapsed: number): void;
  /** Clean up anything not attached to the scene graph (listeners, render targets, ...). */
  dispose?(): void;
}

export interface SceneDefinition {
  title: string;
  /** Shown as it is drawn, without the game's colours, for judging models and surfaces. */
  neutral?: boolean;
  setup(ctx: SceneContext): SceneInstance | void | Promise<SceneInstance | void>;
}

export const defineScene = (definition: SceneDefinition) => definition;
