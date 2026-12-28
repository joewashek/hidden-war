// Downloads a coarse elevation model of the 40 x 40 km around Vemork from Kartverket, for the mountains in the
// distance, and converts it for the game. Run with: node tools/build-vemork-mountains.mjs
// The download is kept as data/raw/vemork/vemork-wide.tif, so reruns don't repeat it.
// Elevation data: ©Kartverket, CC BY 4.0, https://www.kartverket.no
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { fromArrayBuffer } from 'geotiff';

const SPACING = 50; // metres
const SIZE = 801; // posts per side

const root = new URL('../', import.meta.url);
const outDir = new URL('public/assets/terrain/', root);
const raw = new URL('data/raw/vemork/vemork-wide.tif', root);
// The same middle as the detailed terrain, so both fit together
const { center: [east, north] } = JSON.parse(await readFile(new URL('vemork.json', outDir), 'utf8'));
const half = (SIZE * SPACING) / 2;

let buffer = await readFile(raw).catch(() => undefined);
if (!buffer) {
  const url = 'https://wcs.geonorge.no/skwms1/wcs.hoyde-dtm-nhm-25832?' + new URLSearchParams({
    service: 'WCS', version: '1.0.0', request: 'GetCoverage',
    coverage: 'nhm_dtm_topo_25832', crs: 'EPSG:25832', format: 'GeoTIFF',
    bbox: [east - half, north - half, east + half, north + half].join(), width: SIZE, height: SIZE,
  });
  const response = await fetch(url, { signal: AbortSignal.timeout(90_000) });
  if (!response.ok || !response.headers.get('content-type')?.startsWith('image/tiff')) {
    throw new Error(`Download failed: ${response.status} ${(await response.text()).slice(0, 300)}`);
  }
  buffer = Buffer.from(await response.arrayBuffer());
  await mkdir(new URL('./', raw), { recursive: true });
  const partial = new URL(`${raw.href}.part`);
  await writeFile(partial, buffer);
  await rename(partial, raw);
  console.log(`downloaded ${(buffer.length / 1e6).toFixed(1)} MB`);
}

const image = await (await fromArrayBuffer(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength))).getImage();
const [west, , , top] = image.getBoundingBox();
if (image.getWidth() !== SIZE || image.getHeight() !== SIZE || Math.abs(west - east + half) > 1 || Math.abs(top - north - half) > 1) {
  throw new Error('The file is not where or what we asked for');
}
const [heights] = await image.readRasters();
// The model has no heights (0) on some lakes. Fill each to the level of its shore.
for (let start = 0; start < heights.length; start++) {
  if (heights[start] !== 0) continue;
  const lake = new Set([start]);
  const shore = [];
  for (const i of lake) {
    const [x, y] = [i % SIZE, Math.floor(i / SIZE)];
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE) continue;
      const j = ny * SIZE + nx;
      if (heights[j] === 0) lake.add(j);
      else shore.push(heights[j]);
    }
  }
  shore.sort((a, b) => a - b);
  if (shore.length === 0 || shore.at(-1) - shore[0] > 10) throw new Error('A gap in the heights that is not a lake');
  const level = shore[shore.length >> 1];
  for (const i of lake) heights[i] = level;
  console.log(`filled a lake of ${lake.size} posts at ${level.toFixed(0)} m`);
}

let min = Infinity;
let max = -Infinity;
let highest = 0;
heights.forEach((h, i) => {
  if (!(h > 0 && h < 2500)) throw new Error(`missing or implausible height: ${h}`);
  min = Math.min(min, h);
  if (h > max) [max, highest] = [h, i];
});
const heightScale = (max - min) / 65535;
await writeFile(new URL('vemork-mountains.bin', outDir), Uint16Array.from(heights, (h) => Math.round((h - min) / heightScale)));
await writeFile(new URL('vemork-mountains.json', outDir), JSON.stringify({
  data: 'vemork-mountains.bin', size: SIZE, spacing: SPACING, minHeight: min, heightScale,
  crs: 'EPSG:25832', center: [east, north], attribution: '©Kartverket, CC BY 4.0, https://www.kartverket.no',
}, null, 2) + '\n');
const place = (i) => (i - (SIZE - 1) / 2) * SPACING;
console.log({ min, max, highest: [place(highest % SIZE), place(Math.floor(highest / SIZE))] });
