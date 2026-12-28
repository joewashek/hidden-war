import type { BoxObstacle } from '../player/boxObstacles';

export interface NavPoint {
  x: number;
  z: number;
}

export interface NavGridOptions {
  /** The grid covers x and z from -halfExtent to +halfExtent. */
  halfExtent: number;
  /** Metres to keep clear of obstacles. */
  clearance?: number;
  /** Metres per grid cell. */
  cell?: number;
}

const NEIGHBOURS = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2],
] as const;

/** Finds walking routes around fixed box obstacles. */
export class NavGrid {
  private readonly side: number;
  private readonly cell: number;
  private readonly halfExtent: number;
  private readonly closed: Uint8Array;

  constructor(obstacles: readonly BoxObstacle[], { halfExtent, clearance = 0.45, cell = 0.5 }: NavGridOptions) {
    this.cell = cell;
    this.halfExtent = halfExtent;
    this.side = Math.floor((2 * halfExtent) / cell) + 1;
    this.closed = new Uint8Array(this.side * this.side);
    for (let i = 0; i < this.closed.length; i++) {
      const { x, z } = this.point(i);
      const near = obstacles.some((box) => Math.hypot(
        Math.max(box.minX - x, 0, x - box.maxX), Math.max(box.minZ - z, 0, z - box.maxZ),
      ) < clearance);
      if (near) this.closed[i] = 1;
    }
  }

  /**
   * Corner points of a route, ending at `to`. If `to` can't be reached, the route
   * ends at the reachable spot closest to it.
   */
  findPath(from: NavPoint, to: NavPoint): NavPoint[] {
    const start = this.nearestOpen(from);
    const goal = this.index(to);
    if (start < 0) return [];
    const { side, closed } = this;
    const cost = new Float32Array(closed.length).fill(Infinity);
    const previous = new Int32Array(closed.length).fill(-1);
    const done = new Uint8Array(closed.length);
    const away = (i: number) =>
      Math.hypot((i % side) - (goal % side), Math.floor(i / side) - Math.floor(goal / side));

    // A binary heap of [estimated total, cell].
    const heap: [number, number][] = [];
    const push = (entry: [number, number]) => {
      let i = heap.push(entry) - 1;
      while (i > 0) {
        const parent = (i - 1) >> 1;
        if (heap[parent]![0] <= entry[0]) break;
        heap[i] = heap[parent]!;
        i = parent;
      }
      heap[i] = entry;
    };
    const pop = (): number => {
      const top = heap[0]![1];
      const last = heap.pop()!;
      if (heap.length > 0) {
        let i = 0;
        for (;;) {
          let child = 2 * i + 1;
          if (child >= heap.length) break;
          if (child + 1 < heap.length && heap[child + 1]![0] < heap[child]![0]) child++;
          if (heap[child]![0] >= last[0]) break;
          heap[i] = heap[child]!;
          i = child;
        }
        heap[i] = last;
      }
      return top;
    };

    cost[start] = 0;
    push([away(start), start]);
    let closest = start;
    while (heap.length > 0) {
      const current = pop();
      if (done[current]) continue;
      done[current] = 1;
      if (away(current) < away(closest)) closest = current;
      if (current === goal) break;
      const col = current % side;
      const row = Math.floor(current / side);
      const open = (c: number, r: number) => c >= 0 && r >= 0 && c < side && r < side && !closed[r * side + c];
      for (const [dc, dr, length] of NEIGHBOURS) {
        if (!open(col + dc, row + dr)) continue;
        if (dc && dr && !(open(col + dc, row) && open(col, row + dr))) continue; // don't cut corners
        const next = (row + dr) * side + col + dc;
        const total = cost[current]! + length;
        if (total >= cost[next]!) continue;
        cost[next] = total;
        previous[next] = current;
        push([total + away(next), next]);
      }
    }

    const cells: number[] = [];
    for (let i = closest; i >= 0; i = previous[i]!) cells.unshift(i);
    const points = cells.map((i) => this.point(i));
    if (closest === goal) points[points.length - 1] = { x: to.x, z: to.z };
    return this.straighten(points);
  }

  /** Whether someone can walk straight from a to b. */
  isClear(a: NavPoint, b: NavPoint): boolean {
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / (this.cell / 4));
    for (let i = 0; i <= steps; i++) {
      const t = steps === 0 ? 0 : i / steps;
      if (this.closed[this.index({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t })]) return false;
    }
    return true;
  }

  private straighten(points: NavPoint[]): NavPoint[] {
    const result: NavPoint[] = [];
    let at = 0;
    while (at < points.length - 1) {
      let next = points.length - 1;
      while (next > at + 1 && !this.isClear(points[at]!, points[next]!)) next--;
      result.push(points[next]!);
      at = next;
    }
    return result.length > 0 ? result : points;
  }

  private nearestOpen(point: NavPoint): number {
    const index = this.index(point);
    if (!this.closed[index]) return index;
    let best = -1;
    let bestDistance = Infinity;
    for (let i = 0; i < this.closed.length; i++) {
      if (this.closed[i]) continue;
      const { x, z } = this.point(i);
      const distance = Math.hypot(x - point.x, z - point.z);
      if (distance < bestDistance) [best, bestDistance] = [i, distance];
    }
    return best;
  }

  private index({ x, z }: NavPoint): number {
    const toCell = (value: number) =>
      Math.min(Math.max(Math.round((value + this.halfExtent) / this.cell), 0), this.side - 1);
    return toCell(z) * this.side + toCell(x);
  }

  private point(index: number): NavPoint {
    return {
      x: (index % this.side) * this.cell - this.halfExtent,
      z: Math.floor(index / this.side) * this.cell - this.halfExtent,
    };
  }
}
