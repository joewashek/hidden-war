import { Vector3 } from 'three';
import { expect, test } from 'vitest';
import { CharacterMotor, DEFAULT_MOTOR_SETTINGS, type MotorInput } from './CharacterMotor';

/** Ground rising towards +x at a constant angle. */
const ramp = (degrees: number) => ({ heightAt: (x: number) => x * Math.tan((degrees * Math.PI) / 180) });
const input = (x = 0, z = 0, extra: Partial<MotorInput> = {}): MotorInput =>
  ({ move: new Vector3(x, 0, z), stance: 'standing', sprint: false, jump: false, ...extra });

function run(degrees: number, seconds: number, wanted: MotorInput, fps = 60) {
  const motor = new CharacterMotor(ramp(degrees));
  motor.teleport(0, 0);
  for (let i = 0; i < seconds * fps; i++) motor.update(1 / fps, wanted);
  return motor;
}

test('reaches the speed of each stance on the flat, sprinting only when standing', () => {
  const { walkSpeed, sprintSpeed, crouchSpeed, proneSpeed } = DEFAULT_MOTOR_SETTINGS;
  expect(run(0, 2, input(1)).velocity.x).toBeCloseTo(walkSpeed);
  expect(run(0, 2, input(1, 0, { sprint: true })).velocity.x).toBeCloseTo(sprintSpeed);
  expect(run(0, 2, input(1, 0, { sprint: true, stance: 'crouching' })).velocity.x).toBeCloseTo(crouchSpeed);
  expect(run(0, 2, input(1, 0, { sprint: true, stance: 'prone' })).velocity.x).toBeCloseTo(proneSpeed);
});

test('crawls more slowly to the side, and in between on a diagonal', () => {
  const { proneSpeed, proneStrafeSpeed } = DEFAULT_MOTOR_SETTINGS;
  const speed = (sideways: number) => run(0, 2, input(1, 0, { stance: 'prone', sideways })).velocity.x;
  expect(speed(1)).toBeCloseTo(proneStrafeSpeed);
  expect(speed(Math.SQRT1_2)).toBeGreaterThan(proneStrafeSpeed);
  expect(speed(Math.SQRT1_2)).toBeLessThan(proneSpeed);
  expect(run(0, 2, input(1, 0, { sideways: 1 })).velocity.x).toBeCloseTo(DEFAULT_MOTOR_SETTINGS.walkSpeed);
});

test('moves the same distance at different frame rates', () => {
  const slow = run(20, 4, input(1), 20).position.x;
  expect(run(20, 4, input(1), 144).position.x).toBeCloseTo(slow, 1);
});

test('climbs up to the slope limit, more slowly than on the flat', () => {
  const steep = run(43, 3, input(1));
  expect(steep.state).toBe('grounded');
  expect(steep.position.x).toBeGreaterThan(1);
  expect(steep.position.x).toBeLessThan(run(20, 3, input(1)).position.x);
  expect(steep.position.y).toBeCloseTo(ramp(43).heightAt(steep.position.x));
});

test('stands still on a walkable slope', () => {
  expect(run(43, 3, input()).position.x).toBeCloseTo(0);
});

test('slides down slopes past the limit, even when pushing or jumping uphill', () => {
  for (const wanted of [input(), input(1, 0, { sprint: true }), input(1, 0, { jump: true })]) {
    const motor = run(50, 2, wanted);
    expect(motor.state).toBe('sliding');
    expect(motor.position.x).toBeLessThan(-2);
  }
});

test('jumps once per press and lands again', () => {
  const motor = new CharacterMotor(ramp(0));
  motor.teleport(0, 0);
  let peak = 0;
  let takeoffs = 0;
  for (let i = 0; i < 180; i++) {
    const before = motor.state;
    motor.update(1 / 60, input(0, 0, { jump: true }));
    if (before === 'grounded' && motor.state === 'airborne') takeoffs++;
    peak = Math.max(peak, motor.position.y);
  }
  expect(takeoffs).toBe(1);
  expect(peak).toBeCloseTo(3.6 ** 2 / (2 * 9.81), 1);
  expect(motor.state).toBe('grounded');
});

test('cannot jump while crouching or prone', () => {
  expect(run(0, 0.1, input(0, 0, { jump: true })).state).toBe('airborne');
  expect(run(0, 0.1, input(0, 0, { jump: true, stance: 'crouching' })).state).toBe('grounded');
  expect(run(0, 0.1, input(0, 0, { jump: true, stance: 'prone' })).state).toBe('grounded');
});

test('a jump pressed between physics steps is not lost', () => {
  const motor = new CharacterMotor(ramp(0));
  motor.teleport(0, 0);
  motor.update(0.001, input(0, 0, { jump: true }));
  motor.update(0.01, input(0, 0, { jump: true }));
  expect(motor.state).toBe('airborne');
});

test('falls off a ledge instead of sticking to it', () => {
  const motor = new CharacterMotor({ heightAt: (x) => (x < 1 ? 0 : -20) });
  motor.teleport(0, 0);
  for (let i = 0; i < 60; i++) motor.update(1 / 60, input(1));
  expect(motor.state).toBe('airborne');
  expect(motor.position.y).toBeGreaterThan(-20);
  for (let i = 0; i < 180; i++) motor.update(1 / 60, input());
  expect(motor.position.y).toBe(-20);
});

test('stays inside the limit', () => {
  const motor = new CharacterMotor(ramp(0), undefined, { limit: 3 });
  motor.teleport(0, 0);
  for (let i = 0; i < 300; i++) motor.update(1 / 60, input(1));
  expect(motor.position.x).toBe(3);
});
