// Traces the bed of the old railway to Vemork in the height data. Run with: node tools/build-vemork-railway.mjs
//
// The railway ran on a shelf cut into the hillside, which is still there. Starting on it near the plant, this steps
// along the ground that is level from side to side and falls evenly by the railway's published 56 in 1,000.
import { readFileSync, writeFileSync } from 'node:fs';

const folder = 'public/assets/terrain';
const info = JSON.parse(readFileSync(`${folder}/vemork.json`, 'utf8'));
const file = readFileSync(`${folder}/${info.data}`);
const middle = (info.size - 1) / 2;
const at = (column, row) => file.readUInt16LE((row * info.size + column) * 2) * info.heightScale + info.minHeight;

function height(x, z) {
  const u = x / info.spacing + middle, v = z / info.spacing + middle;
  const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
  return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
}

const STEP = 10;
const GRADE = 0.056;
const EDGE = middle * info.spacing - 20;

/** Follows the shelf from a point, in a direction in radians, rising by `grade` until `done`. */
function follow(x, z, direction, grade, done) {
  const points = [];
  let y = height(x, z);
  while (!done(x, z)) {
    let best;
    for (let turn = -24; turn <= 24; turn += 2) {
      const angle = direction + turn * Math.PI / 180;
      const nx = x + Math.cos(angle) * STEP, nz = z + Math.sin(angle) * STEP, ny = height(nx, nz);
      const uneven = Math.max(...[-2, -1, 1, 2].map((w) =>
        Math.abs(height(nx - Math.sin(angle) * w, nz + Math.cos(angle) * w) - ny)));
      const cost = Math.abs(ny - y - grade * STEP) + uneven * 1.5 + Math.abs(turn) * 0.01;
      if (!best || cost < best.cost) best = { cost, nx, nz, ny, angle };
    }
    ({ nx: x, nz: z, ny: y, angle: direction } = best);
    points.push([x, z, y].map((value) => Math.round(value * 100) / 100));
  }
  return points;
}

const START = [300, -67];
const east = follow(...START, Math.atan2(-45, 100), -GRADE, (x) => x > EDGE - STEP);
// Nearer the plant than this the ground is levelled, so the shelf can't be told from the yard.
const west = follow(...START, Math.atan2(27, -50), GRADE, (x) => x < 170);
const points = [...west.reverse(), [...START, Math.round(height(...START) * 100) / 100], ...east];

writeFileSync(`${folder}/vemork-railway.json`, JSON.stringify({
  note: 'x (east), z (south) and height of the railway bed, in metres from the plant, from the plant down the valley. Derived from the height data.',
  attribution: info.attribution,
  points,
}) + '\n');
const [first, last] = [points[0], points.at(-1)];
const length = (points.length - 1) * STEP;
console.log(`${points.length} points, ${length} m, from ${first} to ${last}, falling ${((first[2] - last[2]) / length * 1000).toFixed(1)} in 1,000`);
console.log(`500 m from the plant along the line: about ${points.find(([x, z]) => Math.hypot(x, z) > 500)} (straight-line distance)`);
