// Downloads the Vemork elevation model from Kartverket and converts it for the
// game. Run with: node tools/build-vemork-terrain.mjs
// Tiles are cached in data/raw/vemork, so reruns only download what is missing.
// Elevation data: ©Kartverket, CC BY 4.0, https://www.kartverket.no
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { fromArrayBuffer } from 'geotiff';

const EAST = 469521; // west edge, UTM 32 (EPSG:25832)
const NORTH = 6639167; // north edge
const POSTS = 4001; // 1 m posts per side, so 4000 m between the outer ones
const TILE = 1000; // the server times out on much larger requests
const STEP = 2; // keep every second post: a 2 m grid
const PARALLEL = 4;

const root = new URL('../', import.meta.url);
const rawDir = new URL('data/raw/vemork/', root);
const outDir = new URL('public/assets/terrain/', root);

async function fetchTile({ col, row, width, height }) {
  const file = new URL(`dtm1_${col}_${row}.tif`, rawDir);
  try {
    return await readFile(file);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const west = EAST + col;
  const north = NORTH - row;
  const url = 'https://wcs.geonorge.no/skwms1/wcs.hoyde-dtm-nhm-25832?' + new URLSearchParams({
    service: 'WCS', version: '1.0.0', request: 'GetCoverage',
    coverage: 'nhm_dtm_topo_25832', crs: 'EPSG:25832', format: 'GeoTIFF',
    bbox: [west, north - height, west + width, north].join(), width, height,
  });
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url, { signal: AbortSignal.timeout(60_000) }).catch((error) => error);
    if (response.ok && response.headers.get('content-type')?.startsWith('image/tiff')) {
      const data = Buffer.from(await response.arrayBuffer());
      const partial = new URL(`${file.href}.part`);
      await writeFile(partial, data);
      await rename(partial, file);
      console.log(`downloaded ${col},${row} (${(data.length / 1e6).toFixed(1)} MB)`);
      return data;
    }
    if (attempt === 3) throw new Error(`tile ${col},${row} failed: ${response.status ?? response}`);
    await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
  }
}

await mkdir(rawDir, { recursive: true });
await mkdir(outDir, { recursive: true });

const starts = Array.from({ length: Math.floor(POSTS / TILE) }, (_, i) => i * TILE);
const length = (start) => (start === starts.at(-1) ? POSTS - start : TILE);
const tiles = starts.flatMap((row) =>
  starts.map((col) => ({ col, row, width: length(col), height: length(row) })));

const heights = new Float32Array(POSTS * POSTS).fill(NaN);
const queue = [...tiles];
await Promise.all(Array.from({ length: PARALLEL }, async () => {
  for (let tile = queue.shift(); tile; tile = queue.shift()) {
    const buffer = await fetchTile(tile);
    const tiff = await fromArrayBuffer(
      buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength));
    const image = await tiff.getImage();
    const [west, , , north] = image.getBoundingBox();
    if (image.getWidth() !== tile.width || image.getHeight() !== tile.height
      || Math.abs(west - EAST - tile.col) > 0.01 || Math.abs(north - NORTH + tile.row) > 0.01) {
      throw new Error(`tile ${tile.col},${tile.row} is not where or what we asked for`);
    }
    const [band] = await image.readRasters();
    for (let r = 0; r < tile.height; r++) {
      heights.set(band.subarray(r * tile.width, (r + 1) * tile.width), (tile.row + r) * POSTS + tile.col);
    }
  }
}));

let min = Infinity;
let max = -Infinity;
for (const h of heights) {
  if (!(h > 0 && h < 2500)) throw new Error(`missing or implausible height: ${h}`);
  if (h < min) min = h;
  if (h > max) max = h;
}

const size = (POSTS - 1) / STEP + 1;
const heightScale = (max - min) / 65535;
const out = new Uint16Array(size * size);
for (let r = 0; r < size; r++) {
  for (let c = 0; c < size; c++) {
    out[r * size + c] = Math.round((heights[r * STEP * POSTS + c * STEP] - min) / heightScale);
  }
}

await writeFile(new URL('vemork.bin', outDir), out);
await writeFile(new URL('vemork.json', outDir), JSON.stringify({
  data: 'vemork.bin', size, spacing: STEP, minHeight: min, heightScale,
  crs: 'EPSG:25832', center: [EAST + POSTS / 2, NORTH - POSTS / 2],
  attribution: '©Kartverket, CC BY 4.0, https://www.kartverket.no',
}, null, 2) + '\n');
console.log({ min, max, size, megabytes: out.byteLength / 1e6 });
