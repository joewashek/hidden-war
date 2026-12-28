// Finds the line of the river Måna in the height data and writes public/assets/terrain/vemork-river.json.
// Run after build-vemork-terrain.mjs: node tools/build-vemork-river.mjs
// The line is derived: the cheapest way down the bottom of the gorge, not a surveyed river.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const folder = fileURLToPath(new URL('../public/assets/terrain/', import.meta.url));
const { size, spacing, minHeight, heightScale } = JSON.parse(readFileSync(`${folder}vemork.json`, 'utf8'));
const file = readFileSync(`${folder}vemork.bin`);
const samples = new Uint16Array(file.buffer, file.byteOffset, size * size);
const middle = (size - 1) / 2;
const height = (i) => minHeight + samples[i] * heightScale;
const index = (x, z) => Math.round(z / spacing + middle) * size + Math.round(x / spacing + middle);
const lowest = (points) => points.reduce((a, b) => (height(b) < height(a) ? b : a));

// Up the gorge, south-west of the plant, and where the valley leaves the map in the east
const range = (from, to) => Array.from({ length: (to - from) / spacing + 1 }, (_, i) => from + i * spacing);
const start = lowest(range(250, 420).map((z) => index(-400, z)));
const goal = lowest(range(-1400, -300).map((z) => index(1996, z)));

// Height above the lowest ground within REACH samples, so that roads up the side cost more than the floor
const REACH = 25;
const pass = (from, step, wrap) => {
  const to = new Float32Array(from.length);
  for (let i = 0; i < from.length; i++) {
    let low = Infinity;
    for (let k = -REACH; k <= REACH; k++) {
      const j = i + k * step;
      if (j >= 0 && j < from.length && (!wrap || Math.floor(j / size) === Math.floor(i / size))) low = Math.min(low, from[j]);
    }
    to[i] = low;
  }
  return to;
};
const heights = Float32Array.from(samples, (_, i) => height(i));
const floor = pass(pass(heights, 1, true), size, false);

const best = new Float64Array(size * size).fill(Infinity);
const before = new Int32Array(size * size).fill(-1);
const heap = [[0, start]];
best[start] = 0;
const swap = (a, b) => ([heap[a], heap[b]] = [heap[b], heap[a]]);
while (heap.length > 0) {
  const [cost, here] = heap[0];
  const last = heap.pop();
  if (heap.length > 0) {
    heap[0] = last;
    for (let i = 0; ;) {
      let child = 2 * i + 1;
      if (child + 1 < heap.length && heap[child + 1][0] < heap[child][0]) child++;
      if (child >= heap.length || heap[child][0] >= heap[i][0]) break;
      swap(i, child);
      i = child;
    }
  }
  if (here === goal) break;
  if (cost > best[here]) continue;
  const col = here % size;
  for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    if (col + dc < 0 || col + dc >= size) continue;
    const next = here + dr * size + dc;
    if (next < 0 || next >= heights.length) continue;
    const total = cost + Math.hypot(dc, dr) * (1 + (heights[next] - floor[next]) * 3) + Math.max(heights[next] - heights[here], 0) * 10;
    if (total >= best[next]) continue;
    best[next] = total;
    before[next] = here;
    heap.push([total, next]);
    for (let i = heap.length - 1; i > 0;) {
      const parent = (i - 1) >> 1;
      if (heap[parent][0] <= heap[i][0]) break;
      swap(i, parent);
      i = parent;
    }
  }
}
const line = [];
for (let i = goal; i >= 0; i = before[i]) line.unshift([(i % size - middle) * spacing, (Math.floor(i / size) - middle) * spacing, heights[i]]);

// Smooth the zigzag, and let the water only go down
const WINDOW = 7;
const smooth = line.map((_, i) => {
  const near = line.slice(Math.max(i - WINDOW, 0), i + WINDOW + 1);
  return [0, 1].map((k) => near.reduce((sum, point) => sum + point[k], 0) / near.length);
});
let level = Infinity;
const points = [];
smooth.forEach(([x, z], i) => {
  const near = line.slice(Math.max(i - WINDOW, 0), i + WINDOW + 1).map((point) => point[2]).sort((a, b) => a - b);
  level = Math.min(level, near[Math.floor(near.length / 2)]);
  if (i % 4 === 0 || i === smooth.length - 1) points.push([x, z, level].map((value) => Math.round(value * 100) / 100));
});
writeFileSync(`${folder}vemork-river.json`, `${JSON.stringify({
  note: 'x (east), z (south) and height of the water, in metres from the plant. Derived from the height data.',
  attribution: '©Kartverket, CC BY 4.0, https://www.kartverket.no', points,
})}\n`);
console.log(`${points.length} points, from ${points[0]} to ${points.at(-1)}`);
