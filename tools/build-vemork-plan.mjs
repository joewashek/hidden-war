// Draws the site plan of Vemork over the real ground. Run with: node tools/build-vemork-plan.mjs
// Writes docs/missions/vemork-plan-site.svg (the whole mission) and vemork-plan-yard.svg (the plant).
// Positions are in src/game/missions/vemork-places.json, which the game uses too. Where they come from is in docs/missions/vemork.md, "Site plan". They are x (east) and z (south) in metres.
import { readFileSync, writeFileSync } from 'node:fs';

const folder = 'public/assets/terrain';
const read = (name) => JSON.parse(readFileSync(`${folder}/${name}.json`, 'utf8'));
const info = read('vemork');
const file = readFileSync(`${folder}/${info.data}`);
const middle = (info.size - 1) / 2;
const height = (x, z) => file.readUInt16LE(
  ((Math.round(z / info.spacing) + middle) * info.size + Math.round(x / info.spacing) + middle) * 2) * info.heightScale + info.minHeight;

const river = read('vemork-river').points.map(([x, z]) => [x, z]);
const railway = read('vemork-railway').points.map(([x, z]) => [x, z]);

// How sure we are of the PLACE of each thing.
const SURE = { ground: '#1565c0', inferred: '#c77700', invented: '#c62828' };
/**
 * Shared with the game. area: a filled outline. line: a path. spot: a point. `yard` ones are only on the plan of the plant.
 * `label` is where the name goes.
 */
const THINGS = [
  { name: 'Railway', sure: 'ground', line: railway, label: [330, -62] },
  ...JSON.parse(readFileSync('src/game/missions/vemork-places.json', 'utf8')),
];

/** Lines of equal height, as one path. */
function contours([x0, z0, x1, z1], step, cell) {
  let path = '';
  for (let z = z0; z < z1; z += cell) for (let x = x0; x < x1; x += cell) {
    const corners = [[x, z], [x + cell, z], [x + cell, z + cell], [x, z + cell]].map(([a, b]) => [a, b, height(a, b)]);
    const heights = corners.map((c) => c[2]);
    for (let level = Math.ceil(Math.min(...heights) / step) * step; level < Math.max(...heights); level += step) {
      const cuts = [];
      corners.forEach((a, i) => {
        const b = corners[(i + 1) % 4];
        if (a[2] < level === b[2] < level) return;
        const t = (level - a[2]) / (b[2] - a[2]);
        cuts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t].map((v) => v.toFixed(1)).join(' '));
      });
      for (let i = 0; i + 1 < cuts.length; i += 2) path += `M${cuts[i]}L${cuts[i + 1]}`;
    }
  }
  return path;
}

function draw(name, title, view, { step, cell, text, grid, yard }) {
  const [x0, z0, x1, z1] = view, w = x1 - x0, h = z1 - z0;
  const points = (list) => list.map((p) => p.join(',')).join(' ');
  const out = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0} ${z0} ${w} ${h}" width="1400" font-family="sans-serif" font-size="${text}">`,
    `<title>${title}</title><rect x="${x0}" y="${z0}" width="${w}" height="${h}" fill="#fff"/>`,
    `<path d="${contours(view, step, cell)}" stroke="#b9c2b4" stroke-width="${text / 16}" fill="none"/>`];
  for (let x = Math.ceil(x0 / grid) * grid; x < x1; x += grid) out.push(`<text x="${x}" y="${z1 - text * 0.4}" fill="#777" text-anchor="middle">${x}</text><path d="M${x} ${z0}V${z1 - text * 1.4}" stroke="#ddd" stroke-width="${text / 20}"/>`);
  for (let z = Math.ceil(z0 / grid) * grid; z < z1; z += grid) out.push(`<text x="${x0 + text * 0.2}" y="${z}" fill="#777">${z}</text><path d="M${x0 + text * 2.4} ${z}H${x1}" stroke="#ddd" stroke-width="${text / 20}"/>`);
  out.push(`<polyline points="${points(river)}" fill="none" stroke="#7fb2d9" stroke-width="7" stroke-linejoin="round"/>`);
  for (const { sure, area, line, spot, wide, dash } of THINGS.filter((t) => yard || !t.yard)) {
    const colour = SURE[sure], thin = text / 8;
    if (area) out.push(`<polygon points="${points(area)}" fill="${colour}" fill-opacity=".18" stroke="${colour}" stroke-width="${thin}"/>`);
    if (line) out.push(`<polyline points="${points(line)}" fill="none" stroke="${colour}" stroke-width="${wide ?? thin * 1.6}"${dash ? ` stroke-dasharray="${text / 2}"` : ''}/>`);
    if (spot) out.push(`<circle cx="${spot[0]}" cy="${spot[1]}" r="${text / 3}" fill="${colour}"/>`);
  }
  for (const { name: label, sure, label: at } of THINGS.filter((t) => t.label && (yard || !t.yard))) {
    if (at[0] < x0 || at[0] > x1 || at[1] < z0 || at[1] > z1) continue;
    out.push(`<text x="${at[0]}" y="${at[1]}" fill="${SURE[sure]}" stroke="#fff" stroke-width="${text / 5}" paint-order="stroke" font-weight="bold">${label}</text>`);
  }
  const key = [['#111', `${title}. North is up. Height lines every ${step} m`], [SURE.ground, 'Blue: measured on the ground'],
    [SURE.inferred, 'Orange: worked out from photos, the sketch and the ground'], [SURE.invented, 'Red: its place is made up']];
  out.push(`<rect x="${x0 + text * 3}" y="${z0 + text * 0.4}" width="${text * 33}" height="${text * 6}" fill="#fff" stroke="#999" stroke-width="${text / 16}"/>`);
  key.forEach(([colour, words], i) => out.push(`<text x="${x0 + text * 3.6}" y="${z0 + text * (1.7 + i * 1.35)}" fill="${colour}">${words}</text>`));
  writeFileSync(`docs/missions/${name}.svg`, out.join('\n') + '\n</svg>\n');
}

draw('vemork-plan-site', 'Vemork, February 1943', [-160, -600, 880, 180], { step: 10, cell: 5, text: 14, grid: 100, yard: false });
draw('vemork-plan-yard', 'The plant, February 1943', [-90, -130, 190, 70], { step: 2, cell: 2, text: 4.2, grid: 20, yard: true });
