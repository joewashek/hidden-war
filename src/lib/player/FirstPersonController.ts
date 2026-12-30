import { Vector3, type PerspectiveCamera } from 'three';
import {
  CharacterMotor, DEFAULT_MOTOR_SETTINGS, type Ground, type MotorLimits, type MotorSettings, type Stance,
} from './CharacterMotor';
import type { ViewClearer } from './keepOutside';
import { StepCycle } from './StepCycle';

export interface FirstPersonOptions extends MotorLimits {
  settings?: Partial<MotorSettings>;
  /** Metres above the ground for each stance. */
  eyeHeights?: Partial<Record<Stance, number>>;
  /** Radians per pixel of mouse movement. */
  sensitivity?: number;
  /** Metres the view moves up and down while walking. 0 turns it off. */
  headBob?: number;
  /** Keeps the eyes out of things that bulge further than what stops the body, such as rocks. */
  clearView?: ViewClearer;
}

const MAX_PITCH = (89 * Math.PI) / 180;
const LANDING_DIP = { perMetre: 0.08, most: 0.7 }; // metres the view sinks for each metre fallen
const VIEW_RETURNS = 8; // how quickly the eyes go back over the feet once nothing is in the way, per second
const VIEW_MARGIN = 0.04; // metres, on top of what the camera cuts away
const KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'ShiftLeft', 'ShiftRight', 'KeyQ', 'KeyC', 'Space',
]);

/**
 * Mouse look and keyboard walking. WASD or arrows move, Shift runs, Space jumps.
 * Q toggles crouching and C toggles lying prone; Space also stands back up. (Avoid
 * Ctrl for controls: Ctrl+W closes the browser tab.) Call `lock()` from a click,
 * `update()` every frame while in use, and `dispose()` when done. The camera's
 * `near` must be small, about 0.1, or the ground is clipped away when prone.
 */
export class FirstPersonController {
  readonly motor: CharacterMotor;
  sensitivity: number;
  headBob: number;
  stance: Stance = 'standing';
  /** Called whenever a foot lands, or both after a jump or fall. */
  onStep?: (kind: 'step' | 'land') => void;

  private readonly held = new Set<string>();
  private readonly listeners = new AbortController();
  private readonly move = new Vector3();
  private readonly eyeHeights: Record<Stance, number>;
  private eyeHeight: number;
  private readonly steps = new StepCycle();
  private bobAmount = 0;
  private readonly clearView?: ViewClearer;
  /** How far the eyes are from their place over the feet, to stay out of things. */
  private readonly aside = new Vector3();
  private yaw = 0;
  private pitch = 0;

  constructor(
    private readonly camera: PerspectiveCamera,
    private readonly element: HTMLElement,
    ground: Ground,
    options: FirstPersonOptions = {},
  ) {
    this.motor = new CharacterMotor(ground, { ...DEFAULT_MOTOR_SETTINGS, ...options.settings }, options);
    this.eyeHeights = { standing: 1.7, crouching: 1, prone: 0.35, ...options.eyeHeights };
    this.sensitivity = options.sensitivity ?? 0.002;
    this.headBob = options.headBob ?? 0.025;
    this.clearView = options.clearView;
    this.eyeHeight = this.eyeHeights.standing;

    const { signal } = this.listeners;
    document.addEventListener('mousemove', (event) => {
      if (!this.locked) return;
      this.yaw -= event.movementX * this.sensitivity;
      this.pitch = Math.min(Math.max(this.pitch - event.movementY * this.sensitivity, -MAX_PITCH), MAX_PITCH);
    }, { signal });
    document.addEventListener('keydown', (event) => {
      if (!this.locked || !KEYS.has(event.code)) return;
      event.preventDefault();
      if (event.repeat) return;
      if (event.code === 'KeyQ') this.toggleStance('crouching');
      else if (event.code === 'KeyC') this.toggleStance('prone');
      // When low, Space stands up instead of jumping.
      else if (event.code === 'Space' && this.stance !== 'standing') this.stance = 'standing';
      else this.held.add(event.code);
    }, { signal });
    document.addEventListener('keyup', (event) => this.held.delete(event.code), { signal });
    document.addEventListener('pointerlockchange', () => this.held.clear(), { signal });
    window.addEventListener('blur', () => this.held.clear(), { signal });
  }

  /** True while the mouse is captured and the player has control. */
  get locked(): boolean {
    return document.pointerLockElement === this.element;
  }

  /** Steps taken so far, and how much the player is walking (0 to 1), for things that swing along. */
  get stride(): { phase: number; amount: number } {
    return { phase: this.steps.phase, amount: this.bobAmount };
  }

  /** Turns the view, in radians, such as when a weapon kicks. It shows at the next update. */
  turn(up: number, left: number): void {
    this.pitch = Math.min(Math.max(this.pitch + up, -MAX_PITCH), MAX_PITCH);
    this.yaw += left;
  }

  /** Captures the mouse. Browsers only allow this in response to a click. */
  async lock(): Promise<void> {
    // Otherwise Space would press the button that was clicked last.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    try {
      await this.element.requestPointerLock();
    } catch {
      // Browsers refuse for about a second after Esc. The next click will work.
    }
  }

  unlock(): void {
    if (this.locked) document.exitPointerLock();
  }

  /** Puts the player on the ground at (x, z), looking towards a point. */
  place(x: number, z: number, lookAt: Vector3): void {
    this.motor.teleport(x, z);
    this.stance = 'standing';
    this.eyeHeight = this.eyeHeights.standing;
    this.bobAmount = 0;
    this.aside.set(0, 0, 0);
    const from = this.motor.position;
    const dx = lookAt.x - from.x;
    const dz = lookAt.z - from.z;
    this.yaw = Math.atan2(-dx, -dz);
    this.pitch = Math.atan2(lookAt.y - from.y - this.eyeHeight, Math.hypot(dx, dz));
    this.applyToCamera();
  }

  update(delta: number): void {
    const { held, motor } = this;
    const pressed = (...codes: string[]) => (codes.some((code) => held.has(code)) ? 1 : 0);
    const forward = pressed('KeyW', 'ArrowUp') - pressed('KeyS', 'ArrowDown');
    const right = pressed('KeyD', 'ArrowRight') - pressed('KeyA', 'ArrowLeft');
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    this.move.set(right * cos - forward * sin, 0, -right * sin - forward * cos);
    if (forward && right) this.move.normalize();
    const wasAirborne = motor.state === 'airborne';
    motor.update(delta, {
      move: this.move,
      sideways: right ? 1 / Math.hypot(forward, right) : 0,
      sprint: pressed('ShiftLeft', 'ShiftRight') === 1,
      stance: this.stance,
      jump: held.has('Space'),
    });

    const ease = (rate: number) => 1 - Math.exp(-rate * delta);
    this.eyeHeight += (this.eyeHeights[this.stance] - this.eyeHeight) * ease(8);
    const speed = Math.hypot(motor.velocity.x, motor.velocity.z);
    const walking = motor.state === 'grounded' && speed > 0.2;
    if (wasAirborne && motor.state !== 'airborne') {
      // The knees give, and the view rises again by itself
      this.eyeHeight = Math.max(this.eyeHeight - Math.min(motor.fallen * LANDING_DIP.perMetre, LANDING_DIP.most), 0.25);
      this.onStep?.('land');
    } else if (walking && this.steps.advance(speed, delta)) this.onStep?.('step');
    this.bobAmount += ((walking ? 1 : 0) - this.bobAmount) * ease(8);
    this.aside.multiplyScalar(1 - ease(VIEW_RETURNS));
    this.applyToCamera();
  }

  dispose(): void {
    this.unlock();
    this.listeners.abort();
  }

  private toggleStance(stance: Stance): void {
    this.stance = this.stance === stance ? 'standing' : stance;
  }

  private applyToCamera(): void {
    const bob = -Math.cos(this.steps.phase * 2 * Math.PI) * this.headBob * this.bobAmount;
    const { camera, aside } = this;
    camera.position.copy(this.motor.position);
    camera.position.y += this.eyeHeight + bob;
    if (this.clearView) {
      const { x, y, z } = camera.position;
      // The corners of the picture are where the camera cuts furthest ahead
      const up = Math.tan((camera.fov * Math.PI) / 360) / camera.zoom;
      camera.position.add(aside);
      this.clearView(camera.position, camera.near * Math.hypot(1, up, up * camera.aspect) + VIEW_MARGIN);
      aside.set(camera.position.x - x, camera.position.y - y, camera.position.z - z);
    }
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }
}
