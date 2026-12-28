import { Vector3 } from 'three';
import { aim, type PropSpot } from './Props';

export interface PipeRun {
  straight: PropSpot[];
  elbow: PropSpot[];
  flange: PropSpot[];
}

const BEND = 0.2; // metres an elbow takes up on each side of its corner
const FLANGE_EVERY = 2;

/** Lays pipe from point to point, for the pieces in tools/models/pipes.py. Corners must be square. */
export function pipeRun(points: readonly Vector3[]): PipeRun {
  const run: PipeRun = { straight: [], elbow: [], flange: [] };
  const ways = points.slice(1).map((point, i) => point.clone().sub(points[i]!).normalize());
  ways.forEach((way, i) => {
    const square = Math.abs(way.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
    const facing = aim(way, square);
    const start = points[i]!.clone().addScaledVector(way, i > 0 ? BEND : 0);
    const length = start.distanceTo(points[i + 1]!) - (i < ways.length - 1 ? BEND : 0);
    if (length < -1e-6) throw new Error('No room for the corners');
    const pieces = Math.max(Math.round(length), 1);
    for (let piece = 0; piece < pieces && length > 1e-3; piece++) {
      const at = start.clone().addScaledVector(way, (piece * length) / pieces);
      run.straight.push({ x: at.x, y: at.y, z: at.z, facing, long: length / pieces });
      if (piece > 0 && piece % FLANGE_EVERY === 0) run.flange.push({ x: at.x, y: at.y, z: at.z, facing });
    }
    const next = ways[i + 1];
    if (!next) return;
    if (Math.abs(next.dot(way)) > 1e-3) throw new Error('A pipe can only turn a square corner');
    const { x, y, z } = points[i + 1]!;
    run.elbow.push({ x, y, z, facing: aim(way, next) });
  });
  return run;
}
