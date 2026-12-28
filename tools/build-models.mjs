// Builds the game's models with Blender. Run with: npm run models [-- name ...]
// Each tools/models/<name>.py becomes public/assets/models/<name>.glb.
// Set BLENDER to the path of blender.exe if it isn't found.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const scripts = join(root, 'tools/models');
const out = join(root, 'public/assets/models');
const blends = join(root, 'art/generated');

function findBlender() {
  if (process.env.BLENDER) return process.env.BLENDER;
  const base = 'C:/Program Files/Blender Foundation';
  const versions = existsSync(base) ? readdirSync(base) : [];
  const newest = versions.sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
    .map((version) => join(base, version, 'blender.exe')).find((exe) => existsSync(exe));
  return newest ?? 'blender';
}

const helpers = ['kit.py', 'sculpt.py', 'head_shape.py', 'body_shape.py', 'face.py', 'skeleton.py', 'rifle_shape.py', 'gun.py', 'arm_shape.py', 'plant_shape.py', 'breakable.py', 'prop.py'];
const all = readdirSync(scripts).filter((file) => file.endsWith('.py') && !helpers.includes(file)).map((file) => file.slice(0, -3));
const wanted = process.argv.length > 2 ? process.argv.slice(2) : all;
const unknown = wanted.filter((name) => !all.includes(name));
if (unknown.length > 0) {
  console.error(`No such model: ${unknown.join(', ')}. There is: ${all.join(', ')}`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
mkdirSync(blends, { recursive: true });
const blender = findBlender();
for (const name of wanted) {
  const started = Date.now();
  const { status, stdout, stderr, error } = spawnSync(blender, [
    '--background', '--factory-startup', '--python-exit-code', '1', '--python', join(scripts, `${name}.py`),
    '--', join(out, `${name}.glb`), join(blends, `${name}.blend`),
  ], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 5 * 60_000 });
  if (error || status !== 0) {
    console.error(error ? `Blender failed (${blender}): ${error.message}` : stdout + stderr);
    process.exit(1);
  }
  console.log(`${name}: built in ${((Date.now() - started) / 1000).toFixed(1)} s`);
  stdout.split(/\r?\n/).filter((line) => line.startsWith('model:')).forEach((line) => console.log(`  ${line.slice(7)}`));
}

// The model viewer reads this list.
const built = readdirSync(out).filter((file) => file.endsWith('.glb') && !file.endsWith('-moves.glb')).map((file) => file.slice(0, -4));
writeFileSync(join(out, 'index.json'), `${JSON.stringify(built, null, 2)}\n`);
