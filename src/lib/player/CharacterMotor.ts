import { Vector3 } from 'three';
import type { ObstacleResolver } from './boxObstacles';

/** Anything the character can stand on. HeightField fits this. */
export interface Ground {
  heightAt(x: number, z: number): number;
}

export type Stance = 'standing' | 'crouching' | 'prone';

export interface MotorSettings {
  walkSpeed: number;
  sprintSpeed: number;
  crouchSpeed: number;
  proneSpeed: number;
  /** Crawling straight to the side. Diagonals fall in between. */
  proneStrafeSpeed: number;
  jumpSpeed: number;
  gravity: number;
  /** Degrees. On anything steeper the character slides and can't push uphill. */
  maxSlope: number;
  /** How much climbing slows the character. 0 means no extra effort uphill. */
  uphillPenalty: number;
  /** Metres each side over which steepness is measured, to ignore small bumps. */
  slopeProbe: number;
  /** How quickly the character reaches the wanted speed, per second. */
  grip: number;
}

export const DEFAULT_MOTOR_SETTINGS: MotorSettings = {
  walkSpeed: 4,
  sprintSpeed: 7,
  crouchSpeed: 1.8,
  proneSpeed: 0.6,
  proneStrafeSpeed: 0.4,
  jumpSpeed: 3.6,
  gravity: 9.81,
  maxSlope: 45,
  uphillPenalty: 0.3,
  slopeProbe: 1,
  grip: 9,
};

export interface MotorInput {
  /** Wanted direction in world space, length 0 to 1. y is ignored. */
  move: Vector3;
  /** How far `move` points to the character's side: 0 is straight ahead or back, 1 straight sideways. 0 if left out. */
  sideways?: number;
  stance: Stance;
  /** Only works while standing. */
  sprint: boolean;
  /** Only works while standing. */
  jump: boolean;
}

export interface MotorLimits {
  /** Keeps the character within this distance of x = 0 and z = 0. */
  limit?: number;
  /** Walls and other things to walk around. */
  obstacles?: ObstacleResolver;
  /** Share of the normal speed at a place, such as inside a bush. 1 is unhindered. */
  slowdown?: (position: Vector3) => number;
  /** Half the character's width in metres. */
  radius?: number;
}

export type MotorState = 'grounded' | 'sliding' | 'airborne';

const STEP = 1 / 120;
const SLIDE_DRAG = 0.8;
const AIR_CONTROL = 0.5;
const STEEPEST_CONTACT = Math.tan((70 * Math.PI) / 180);

/** Moves a character over ground. No camera, input or rendering in here. */
export class CharacterMotor {
  /** Position of the feet. */
  readonly position = new Vector3();
  readonly velocity = new Vector3();
  state: MotorState = 'grounded';
  /** Steepness underfoot in degrees. */
  slope = 0;

  private readonly gradient = { x: 0, z: 0 };
  private contactSpeed = 0;
  private remainder = 0;
  private jumpHeld = false;

  constructor(
    private readonly ground: Ground,
    readonly settings: MotorSettings = { ...DEFAULT_MOTOR_SETTINGS },
    private readonly limits: MotorLimits = {},
  ) {}

  teleport(x: number, z: number): void {
    this.position.set(x, this.ground.heightAt(x, z), z);
    this.velocity.set(0, 0, 0);
    this.contactSpeed = 0;
    this.remainder = 0;
    this.state = 'grounded';
    this.readSlope();
  }

  /** Advances in fixed steps, so movement is the same at any frame rate. */
  update(delta: number, input: MotorInput): void {
    // One jump per press, kept until a step has run to use it.
    let jump = input.jump && !this.jumpHeld;
    this.remainder += delta;
    while (this.remainder >= STEP) {
      this.remainder -= STEP;
      this.step(input, jump);
      jump = false;
      this.jumpHeld = input.jump;
    }
    if (!input.jump) this.jumpHeld = false;
  }

  private step(input: MotorInput, jump: boolean): void {
    const { position, velocity, settings } = this;

    if (this.state !== 'airborne') {
      this.readSlope();
      this.state = this.slope > settings.maxSlope ? 'sliding' : 'grounded';
      if (this.state === 'grounded') this.walk(input);
      else this.slide(input);
      if (jump && this.state === 'grounded' && input.stance === 'standing') {
        velocity.y = settings.jumpSpeed;
        this.state = 'airborne';
      }
    } else {
      velocity.x += input.move.x * AIR_CONTROL * STEP;
      velocity.z += input.move.z * AIR_CONTROL * STEP;
    }

    const dx = velocity.x * STEP;
    const dz = velocity.z * STEP;
    const { limit = Infinity, obstacles, radius = 0.3 } = this.limits;
    position.x += dx;
    position.z += dz;
    obstacles?.(position, radius);
    position.x = Math.min(Math.max(position.x, -limit), limit);
    position.z = Math.min(Math.max(position.z, -limit), limit);
    const ground = this.ground.heightAt(position.x, position.z);

    if (this.state !== 'airborne') {
      const drop = position.y - ground;
      if (drop <= Math.hypot(dx, dz) * STEEPEST_CONTACT + 0.001) {
        this.contactSpeed = (ground - position.y) / STEP;
        position.y = ground;
        velocity.y = 0;
        return;
      }
      // Went over an edge: keep the vertical speed from following the ground.
      velocity.y = Math.min(this.contactSpeed, 0);
      this.state = 'airborne';
    }

    velocity.y -= settings.gravity * STEP;
    position.y += velocity.y * STEP;
    if (position.y <= ground) {
      position.y = ground;
      velocity.y = 0;
      this.contactSpeed = 0;
      this.readSlope();
      this.state = this.slope > settings.maxSlope ? 'sliding' : 'grounded';
    }
  }

  private walk({ move, sideways = 0, sprint, stance }: MotorInput): void {
    const { velocity, settings, gradient } = this;
    const amount = Math.min(Math.hypot(move.x, move.z), 1);
    let x = 0;
    let z = 0;
    if (amount > 0) {
      const length = Math.hypot(move.x, move.z);
      x = move.x / length;
      z = move.z / length;
      const base = {
        standing: sprint ? settings.sprintSpeed : settings.walkSpeed,
        crouching: settings.crouchSpeed,
        prone: 1 / Math.hypot(Math.sqrt(1 - sideways ** 2) / settings.proneSpeed, sideways / settings.proneStrafeSpeed),
      }[stance];
      const climb = gradient.x * x + gradient.z * z;
      // Speed is along the ground, so it covers less distance on a slope, and
      // going up costs extra.
      const speed = (base * amount * (this.limits.slowdown?.(this.position) ?? 1)) / Math.hypot(1, climb) / (1 + Math.max(climb, 0) * settings.uphillPenalty);
      x *= speed;
      z *= speed;
    }
    const blend = 1 - Math.exp(-settings.grip * STEP);
    velocity.x += (x - velocity.x) * blend;
    velocity.z += (z - velocity.z) * blend;
  }

  private slide({ move }: MotorInput): void {
    const { velocity, settings, gradient } = this;
    const steepness = Math.hypot(gradient.x, gradient.z);
    const upX = gradient.x / steepness;
    const upZ = gradient.z / steepness;
    const angle = Math.atan(steepness);
    const pull = settings.gravity * Math.sin(angle) * Math.cos(angle);
    // Steer across or down the slope, never up it.
    const uphill = Math.max(move.x * upX + move.z * upZ, 0);
    velocity.x += (-upX * pull + (move.x - upX * uphill) * 2) * STEP;
    velocity.z += (-upZ * pull + (move.z - upZ * uphill) * 2) * STEP;
    const drag = Math.exp(-SLIDE_DRAG * STEP);
    velocity.x *= drag;
    velocity.z *= drag;
  }

  private readSlope(): void {
    const { x, z } = this.position;
    const { ground, gradient } = this;
    const probe = this.settings.slopeProbe;
    gradient.x = (ground.heightAt(x + probe, z) - ground.heightAt(x - probe, z)) / (2 * probe);
    gradient.z = (ground.heightAt(x, z + probe) - ground.heightAt(x, z - probe)) / (2 * probe);
    this.slope = (Math.atan(Math.hypot(gradient.x, gradient.z)) * 180) / Math.PI;
  }
}
