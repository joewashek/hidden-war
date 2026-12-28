import { Euler, Quaternion, Vector3, type PerspectiveCamera } from 'three';
import type { FirstPersonController } from '@lib/player/FirstPersonController';
import type { Arms } from './Arms';
import { TASKS, type Task, type TaskName } from './tasks';

const GLIDE = 0.55; // seconds to step up to the work unless the task says otherwise, and to stand up again
const ease = (t: number) => t * t * (3 - 2 * t);

/**
 * Lets the player do a task in the game: brings their eyes to where the hands fit the work, does it, and gives them
 * back control. While `busy`, don't update the player.
 */
export class HandsOn {
  private stage: 'idle' | 'going' | 'working' | 'returning' = 'idle';
  private name: TaskName = 'shove';
  private along = 0;
  private yaw = 0;
  private readonly from = { position: new Vector3(), quaternion: new Quaternion() };
  private readonly to = { position: new Vector3(), quaternion: new Quaternion() };

  constructor(private readonly arms: Arms, private readonly player: FirstPersonController, private readonly camera: PerspectiveCamera) {}

  get busy(): boolean {
    return this.stage !== 'idle';
  }

  /** `target` is what is worked on, and `yaw` the way the player faces it: 0 looks along -z, as cameras do. */
  start(name: TaskName, target: Vector3, yaw = 0): void {
    if (this.busy || this.arms.task) return;
    const task: Task = TASKS[name];
    const { ahead, below, left = 0 } = task.target;
    this.name = name;
    this.yaw = yaw;
    this.remember();
    this.to.position.set(Math.sin(yaw) * ahead + Math.cos(yaw) * left, below, Math.cos(yaw) * ahead - Math.sin(yaw) * left).add(target);
    this.to.quaternion.setFromEuler(new Euler(-task.lookDown, yaw, 0, 'YXZ'));
    this.stage = 'going';
  }

  /** Stops at once, such as when the game starts over. */
  cancel(): void {
    this.stage = 'idle';
  }

  /** Call every frame before the arms are updated. */
  update(delta: number): void {
    const { camera, from, to, arms, yaw } = this;
    if (!this.busy) return;
    if (this.stage === 'working') {
      camera.position.copy(to.position);
      camera.position.x -= Math.sin(yaw) * arms.lunge;
      camera.position.z -= Math.cos(yaw) * arms.lunge;
      camera.quaternion.copy(to.quaternion);
      if (arms.task) return;
      this.remember();
      // Up on their feet again, still facing the work
      const { x, y, z } = to.position;
      this.player.place(x, z, new Vector3(x - Math.sin(yaw) * 2, y, z - Math.cos(yaw) * 2));
      to.position.copy(camera.position);
      to.quaternion.copy(camera.quaternion);
      this.stage = 'returning';
    }
    const { stepUp = GLIDE }: Task = TASKS[this.name];
    this.along = Math.min(this.along + delta / (this.stage === 'going' ? stepUp : GLIDE), 1);
    camera.position.lerpVectors(from.position, to.position, ease(this.along));
    camera.quaternion.slerpQuaternions(from.quaternion, to.quaternion, ease(this.along));
    if (this.along < 1) return;
    if (this.stage === 'going') arms.perform(this.name);
    this.stage = this.stage === 'going' ? 'working' : 'idle';
  }

  private remember(): void {
    this.from.position.copy(this.camera.position);
    this.from.quaternion.copy(this.camera.quaternion);
    this.along = 0;
  }
}
