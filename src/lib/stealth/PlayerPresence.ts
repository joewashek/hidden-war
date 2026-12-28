import { Vector3 } from 'three';
import type { CharacterMotor, MotorState, Stance } from '../player/CharacterMotor';

export interface NoiseSettings {
  /** Metres at which each movement can be heard. Standing still is silent. */
  walk: number;
  run: number;
  crouch: number;
  prone: number;
  /** Landing after a jump or fall. */
  land: number;
}

export const DEFAULT_NOISE: NoiseSettings = { walk: 5, run: 12, crouch: 0, prone: 0, land: 8 };

// Heights of the body parts someone could spot, in metres above the feet.
const BODY: Record<Stance, readonly number[]> = {
  standing: [0.3, 1, 1.65],
  crouching: [0.2, 0.6, 1],
  prone: [0.1, 0.3],
};
const MOVING = 0.4;
const LANDING_TIME = 0.25;

/** What there is to see and hear of the player. */
export class PlayerPresence {
  readonly position = new Vector3();
  /** Points on the body; cover hides them one by one. */
  readonly body: Vector3[] = [];
  stance: Stance = 'standing';
  speed = 0;
  /** Metres at which the player can be heard right now. */
  noise = 0;
  /** The noise is a shot. Set by the scene after each `update`, which clears it. */
  danger = false;
  /** 0 to 1, set by the scene. */
  light = 1;

  private landing = 0;
  private lastState: MotorState = 'grounded';

  constructor(readonly settings: NoiseSettings = { ...DEFAULT_NOISE }) {}

  update(delta: number, motor: CharacterMotor, stance: Stance): void {
    this.position.copy(motor.position);
    this.stance = stance;
    this.danger = false;
    this.speed = Math.hypot(motor.velocity.x, motor.velocity.z);
    this.body.length = 0;
    for (const height of BODY[stance]) this.body.push(motor.position.clone().setY(motor.position.y + height));

    this.landing = Math.max(this.landing - delta, 0);
    if (this.lastState === 'airborne' && motor.state !== 'airborne') this.landing = LANDING_TIME;
    this.lastState = motor.state;

    const { walk, run, crouch, prone, land } = this.settings;
    this.noise = this.landing > 0 ? land : 0;
    if (motor.state === 'airborne' || this.speed < MOVING) return;
    const running = this.speed > (motor.settings.walkSpeed + motor.settings.sprintSpeed) / 2;
    const moving = { standing: running ? run : walk, crouching: crouch, prone }[stance];
    this.noise = Math.max(this.noise, moving);
  }
}
