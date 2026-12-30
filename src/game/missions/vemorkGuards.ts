import { NavGrid, type NavPoint } from '@lib/navigation/NavGrid';
import type { Ground } from '@lib/player/CharacterMotor';
import type { PatrolStop } from '@lib/stealth/Sentry';
import type { SoldierLook } from '../soldier/SoldierLook';
import type { Obstacles } from './vemorkLayout';

/** Degrees the player can climb. Steeper than usual: the climb to the railway needs it. */
export const MAX_SLOPE = 52;
const GUARD_SLOPE = 34; // degrees, for guards on their rounds
const YARD = { center: { x: 55, z: -40 }, halfExtent: 125 };
const BRIDGE = { center: { x: 270, z: -170 }, halfExtent: 60 };

export interface GuardPlan {
  post: NavPoint & { yaw: number };
  patrol?: readonly PatrolStop[];
  look?: Partial<SoldierLook>;
}

// Documented: about 15 men at the plant, two of them on the bridge, and a guardhouse in the yard. Every post and round here
// is made up, and so is having only three men outside. Yaw 0 faces south, a quarter turn faces east.
export const GUARDS: readonly GuardPlan[] = [
  {
    // From the guardhouse along the yard towards the gate
    post: { x: 24, z: -26, yaw: 1.6 },
    patrol: [{ x: 24, z: -26, yaw: 1.6, wait: 8 }, { x: 64, z: -14, yaw: 1.6, wait: 4 }, { x: 118, z: -6, yaw: 1.8, wait: 10 }, { x: 64, z: -14 }],
  },
  {
    // Around the low side of the factory, past the window and the door
    post: { x: 66, z: -44, yaw: 2.6 }, look: { height: 'taller', build: 'heavy', nose: 0.7, jaw: 0.6, skinTone: 0.5 },
    patrol: [{ x: 66, z: -44, yaw: 2.6, wait: 6 }, { x: 53, z: -60, yaw: 3, wait: 3 }, { x: 34, z: -76, yaw: 2.8, wait: 5 }, { x: -20, z: -74, yaw: 3, wait: 9 }, { x: 34, z: -76 }, { x: 53, z: -60 }],
  },
  {
    // South of the railway, behind the wagons
    post: { x: 76, z: 9, yaw: 1.6 }, look: { height: 'shorter', nose: 0.3, jaw: 0.4 },
    patrol: [{ x: 76, z: 9, yaw: 1.6, wait: 12 }, { x: 134, z: 8, yaw: 1.6, wait: 8 }],
  },
  { post: { x: 233, z: -190.5, yaw: 3.1 } },
  { post: { x: 246, z: -190.5, yaw: 1.6 }, look: { build: 'heavy', jaw: 0.7 } },
];

/** Ways for guards to walk, as things open and close. Call `changed` after that. */
export function navigation(ground: Ground, obstacles: Obstacles): { findPath(from: NavPoint, to: NavPoint): NavPoint[]; changed(): void } {
  const steepest = Math.tan((GUARD_SLOPE * Math.PI) / 180);
  const closedAt = (x: number, z: number) => Math.hypot(ground.heightAt(x + 1, z) - ground.heightAt(x - 1, z), ground.heightAt(x, z + 1) - ground.heightAt(x, z - 1)) / 2 > steepest;
  const build = () => [YARD, BRIDGE].map(({ center, halfExtent }) => new NavGrid(obstacles.all, { center, halfExtent, closedAt }));
  let [yard, bridge] = build() as [NavGrid, NavGrid];
  return {
    findPath: (from, to) => (from.x > BRIDGE.center.x - BRIDGE.halfExtent ? bridge : yard).findPath(from, to),
    changed: () => ([yard, bridge] = build() as [NavGrid, NavGrid]),
  };
}
