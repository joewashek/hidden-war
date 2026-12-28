import type { Vector3 } from 'three';

/** An upright cylinder, in metres. */
export interface RoundObstacle {
  x: number;
  z: number;
  radius: number;
  bottom: number;
  /** Someone whose feet are above this passes over it. */
  top: number;
  /** Lets people through at this share of their speed, instead of stopping them. */
  slowsTo?: number;
}

const CELL = 4; // metres
/** The furthest one push moves somebody. More than a runner covers in a step, so nobody gets in, but whoever lands inside is eased out. */
const PUSH = 0.08;
const cellKey = (column: number, row: number) => (column + 32768) * 65536 + row + 32768;

/** Any number of cylinders. Only those close by are looked at. */
export class RoundObstacles {
  private readonly cells = new Map<number, RoundObstacle[]>();

  constructor(readonly all: readonly RoundObstacle[]) {
    for (const one of all) {
      const [left, right, back, front] = [one.x - one.radius, one.x + one.radius, one.z - one.radius, one.z + one.radius].map((edge) => Math.floor(edge / CELL)) as [number, number, number, number];
      for (let column = left; column <= right; column++) {
        for (let row = back; row <= front; row++) {
          const key = cellKey(column, row);
          const cell = this.cells.get(key);
          if (cell) cell.push(one);
          else this.cells.set(key, [one]);
        }
      }
    }
  }

  /** Pushes a position out of the solid ones. Fits the character motor's `obstacles`. */
  readonly resolve = (position: Vector3, radius: number): void => {
    this.near(position, radius, (one) => {
      if (one.slowsTo !== undefined) return;
      const dx = position.x - one.x;
      const dz = position.z - one.z;
      const distance = Math.hypot(dx, dz);
      const push = Math.min(one.radius + radius - distance, PUSH);
      position.x += (distance > 0 ? dx / distance : 1) * push;
      position.z += (distance > 0 ? dz / distance : 0) * push;
    });
  };

  /** Share of the normal speed at a position. Fits the character motor's `slowdown`. */
  readonly slowdown = (position: Vector3): number => {
    let share = 1;
    this.near(position, 0, (one) => (share = Math.min(share, one.slowsTo ?? 1)));
    return share;
  };

  /** Calls `found` once for each cylinder touched by a circle around the feet. */
  private near(feet: Vector3, radius: number, found: (one: RoundObstacle) => void): void {
    const { x, y, z } = feet;
    const left = Math.floor((x - radius) / CELL);
    const right = Math.floor((x + radius) / CELL);
    const back = Math.floor((z - radius) / CELL);
    const front = Math.floor((z + radius) / CELL);
    const seen = left === right && back === front ? undefined : new Set<RoundObstacle>();
    for (let column = left; column <= right; column++) {
      for (let row = back; row <= front; row++) {
        for (const one of this.cells.get(cellKey(column, row)) ?? []) {
          if (y >= one.top || seen?.has(one)) continue;
          if (Math.hypot(feet.x - one.x, feet.z - one.z) >= one.radius + radius) continue;
          seen?.add(one);
          found(one);
        }
      }
    }
  }
}
