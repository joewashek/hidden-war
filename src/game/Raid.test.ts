import { expect, test } from 'vitest';
import type { GuardView } from './Alarm';
import { Health } from './player/Health';
import { Raid } from './Raid';

const DT = 1 / 60;
const calm: GuardView = { state: 'calm', sees: false, distance: 20 };
const run = <Task extends string>(raid: Raid<Task>, seconds: number, ...guards: GuardView[]) => {
  for (let i = 0; i < Math.round(seconds / DT); i++) raid.update(DT, guards);
};

test('goes from door to charge to fuse, and is won some seconds after the blast', () => {
  const raid = new Raid();
  expect(raid.next).toBe('door');
  raid.done('door');
  expect(raid.next).toBe('charge');
  raid.done('charge');
  raid.done('fuse');
  expect(raid.next).toBeUndefined();
  run(raid, 30, calm, calm);
  expect(raid.outcome).toBe('playing');
  raid.blast(true);
  run(raid, 4.8, calm);
  expect(raid.outcome).toBe('playing');
  run(raid, 0.4, calm);
  expect(raid.outcome).toBe('won');
});

test('standing too close to the blast loses, and any one guard can catch you', () => {
  const near = new Raid();
  near.blast(false);
  expect(near.outcome).toBe('blown up');
  const caught = new Raid();
  run(caught, 1, calm, { state: 'alert', sees: true, distance: 1 });
  expect(caught.outcome).toBe('caught');
  caught.blast(true);
  expect(caught.blasted).toBe(false);
});

test('one certain guard is enough for the alarm, and it only ends once all are calm', () => {
  const raid = new Raid();
  run(raid, 2, calm, { state: 'alert', sees: true, distance: 9 });
  expect(raid.alarm.on).toBe(true);
  run(raid, 20, calm, { state: 'searching', sees: false, distance: 9 });
  expect(raid.alarm.on).toBe(true);
  run(raid, 6.1, calm, calm);
  expect(raid.alarm.on).toBe(false);
  expect(raid.alarm.times).toBe(1);
});

test('the third wound ends the raid, but not one that is over', () => {
  const health = new Health();
  const raid = new Raid();
  for (const left of [true, true, false]) {
    health.hurt();
    expect(health.down).toBe(!left);
  }
  raid.shot();
  expect(raid.outcome).toBe('shot');
  const won = new Raid();
  won.blast(true);
  run(won, 6, calm);
  won.shot();
  expect(won.outcome).toBe('won');
});

test('a raid can have its own tasks, and be won only by getting away after the blast', () => {
  const raid = new Raid({ tasks: ['gate', 'inside', 'fuse'], escape: true });
  raid.done('inside');
  expect(raid.next).toBe('fuse');
  raid.done('fuse');
  raid.escaped();
  expect(raid.outcome).toBe('playing');
  raid.blast(true);
  run(raid, 60, calm);
  expect(raid.outcome).toBe('playing');
  raid.escaped();
  expect(raid.outcome).toBe('won');
});
