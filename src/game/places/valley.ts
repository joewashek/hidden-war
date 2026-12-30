import { Color, Group, Vector3, type PerspectiveCamera, type Texture, type WebGLRenderer } from 'three';
import { LineSound } from '@lib/audio/LineSound';
import type { SoundPlayer } from '@lib/audio/SoundPlayer';
import { plantObstacles } from '@lib/nature/plantObstacles';
import { plantSurfaces } from '@lib/nature/plantSurfaces';
import { Planting, type Spot } from '@lib/nature/Planting';
import type { PlantModel } from '@lib/nature/plantModels';
import { scatter } from '@lib/nature/scatter';
import type { Ground } from '@lib/player/CharacterMotor';
import type { ViewClearer } from '@lib/player/keepOutside';
import { RoundObstacles } from '@lib/player/roundObstacles';
import { ChunkedTerrain } from '@lib/terrain/ChunkedTerrain';
import { CliffFaces } from '@lib/terrain/CliffFaces';
import { loadHeightField, type HeightField } from '@lib/terrain/HeightField';
import { Mountains } from '@lib/terrain/Mountains';
import { River, RIVER_STEP, riverCourse } from '@lib/terrain/River';
import { rockySnow } from '@lib/terrain/rockySnow';
import { tileFbm } from '@lib/textures/proceduralTexture';
import { rock as rockTexture } from '@lib/textures/rock';
import { blocksView, BUSH_SPEED, plantRule } from '../nature/plantRules';

// The real shape of the valley with trees on it. Which plants grow there is documented, but every single
// tree, bush and rock stands where we put it, and how thick the woods were in 1943 is a guess.
// See docs/missions/vemork.md.
// The night of the raid was overcast, pitch dark and mild, with a strong, gusting wind. Snowfall that night is our choice.
export const VALLEY_LIGHTS = {
  'overcast night': {
    sky: 0x1b222e, dark: 0x121822, clouds: 0x2b3543, fog: [25, 3400], above: 0x8496b4, below: 0x3f4a5e, level: 0.66, color: 0x9fb0cc, strength: 0.22, flakes: 0x7a889d,
  },
  moonlight: {
    sky: 0x101827, dark: 0x0a101c, clouds: 0x26324a, fog: [60, 5500], above: 0x6f8fc5, below: 0x3c4b68, level: 0.42, color: 0xa9c2f0, strength: 0.6, flakes: 0x8b9cb8,
  },
  day: {
    sky: 0xa9b6c4, dark: 0x8492a2, clouds: 0xbcc7d2, fog: [100, 8500], above: 0xdfe9ff, below: 0x9aa2ac, level: 1.5, color: 0xfff1dc, strength: 2.2, flakes: 0xf2f5f9,
  },
} as const;
const CONIFERS_END = 900; // metres above the sea, documented
const PLANT_CLEARING = 130;
const RIVER_HALF_WIDTH = 3.6;
const STEEPEST_SNOW = 0.66; // of the upward part of the slope's normal; steeper is rock
const WADING_SPEED = 0.55;

export interface ValleyOptions {
  renderer: WebGLRenderer;
  /** From loadPlants. Not disposed. */
  models: ReadonlyMap<string, PlantModel>;
  /** Not disposed. */
  snowMap: Texture;
  /** Changes the measured ground, such as to level it for a building. */
  shape?(measured: HeightField): HeightField;
  /** Where nothing may grow. */
  clear?(x: number, z: number): boolean;
}

/** The gorge and its surroundings: ground, cliffs, river, mountains and woods. Add it to the scene. */
export class Valley extends Group {
  /** How much snow lies on the trees. Call `planting.retake()` after changing it. */
  readonly snow = { value: 0.55 };
  /** What people stand on outdoors, which includes the ice. */
  readonly ground: Ground;

  private constructor(
    readonly field: HeightField, readonly river: River, readonly terrain: ChunkedTerrain, readonly cliffs: CliffFaces,
    private readonly mountains: Mountains, readonly spots: readonly Spot[], options: ValleyOptions, private readonly materials: readonly { dispose(): void }[],
  ) {
    super();
    const { models, renderer } = options;
    this.ground = { heightAt: (x, z) => Math.max(field.heightAt(x, z), river.iceAt(x, z)) };
    this.planting = new Planting({ models: models as Map<string, PlantModel>, renderer, snow: this.snow }, [...spots]);
    this.plants = new RoundObstacles(plantObstacles(spots, models, field, plantRule, BUSH_SPEED));
    const plants = plantSurfaces(spots, models, blocksView);
    this.clearView = (eye, clear) => {
      plants(eye, clear);
      cliffs.clearView(eye, clear);
    };
    this.add(mountains, terrain, cliffs, river, this.planting);
  }

  readonly planting: Planting;
  /** Plants and rocks that get in the way. */
  readonly plants: RoundObstacles;
  /** Keeps the player's eyes out of trunks, rocks and cliffs. */
  readonly clearView: ViewClearer;

  static async load(options: ValleyOptions): Promise<Valley> {
    const { snowMap, shape = (field) => field, clear = () => false } = options;
    const [measured, wide, line] = await Promise.all([
      loadHeightField('assets/terrain/vemork.json'), loadHeightField('assets/terrain/vemork-mountains.json'),
      fetch('assets/terrain/vemork-river.json').then((file) => file.json() as Promise<{ points: [number, number, number][] }>),
    ]);
    const rockMap = rockTexture();
    // Narrow, as most of the water ran through tunnels. See docs/missions/vemork.md.
    const course = riverCourse(line.points, RIVER_HALF_WIDTH);
    const field = shape(measured).withChannel(course);
    const earth = rockySnow({ snow: snowMap, rock: rockMap });
    const terrain = new ChunkedTerrain(field, { material: earth });
    const cliffs = new CliffFaces(field, { material: earth, area: { minX: -700, maxX: 1200, minZ: -1100, maxZ: 600 } });
    const river = new River({ course, snow: snowMap });
    terrain.children.forEach((chunk) => (chunk.receiveShadow = true));
    // The real mountains around the valley, in white, bare rock and dark woods. Where the woods are is a guess
    // from the documented height at which they end.
    const [white, stone, forest] = [new Color(0xe4e9f1), new Color(0x4c4e53), new Color(0x3f4a53)];
    const mountains = new Mountains(wide, {
      hole: field.halfExtent,
      colorAt: (height, normal, target, x, z) => {
        const ragged = tileFbm(x / 9000 + 5, z / 9000 + 5, 24, 4, 91) - 0.5;
        const wooded = Math.min(Math.max((CONIFERS_END + ragged * 260 - height) / 120, 0), 1) * Math.min(Math.max((0.9998 - normal.y) * 400, 0), 1);
        target.copy(white).lerp(forest, wooded * (0.55 + ragged * 0.6));
        target.lerp(stone, Math.min(Math.max((0.80 + ragged * 0.12 - normal.y) * 7, 0), 1) * 0.85);
      },
    });
    return new Valley(field, river, terrain, cliffs, mountains, grow(field, river, cliffs, clear), options, [earth, rockMap]);
  }

  /** Share of the normal speed, such as in a bush or in the water. */
  readonly slowdown = (at: Vector3): number => Math.min(this.plants.slowdown(at), this.river.inWater(at.x, at.y, at.z) ? WADING_SPEED : 1);

  /** Whether the ground takes a footprint. */
  takesPrints(x: number, z: number): boolean {
    return !this.river.isBare(x, z) && lie(this.field, x, z).y > STEEPEST_SNOW;
  }

  /** Call after the camera has jumped somewhere else, or the ground there is missing for a moment. */
  arrive({ position }: PerspectiveCamera): void {
    this.terrain.update(position, Infinity);
    this.cliffs.update(position, Infinity);
  }

  update(delta: number, camera: PerspectiveCamera, sky: Color): void {
    this.terrain.update(camera.position);
    this.cliffs.update(camera.position);
    this.river.update(delta, sky);
    this.planting.update(camera);
  }

  dispose(): void {
    for (const part of [this.planting, this.terrain, this.mountains, this.cliffs, this.river, ...this.materials]) part.dispose();
    this.removeFromParent();
  }
}

/** The way up from the ground at a place. */
export function lie(ground: Ground, x: number, z: number, target = new Vector3()): Vector3 {
  return target.set(ground.heightAt(x - 2, z) - ground.heightAt(x + 2, z), 4, ground.heightAt(x, z - 2) - ground.heightAt(x, z + 2)).normalize();
}

function grow(field: HeightField, river: River, cliffs: CliffFaces, clear: (x: number, z: number) => boolean): Spot[] {
  const up = new Vector3();
  const spots: Spot[] = [];
  const add = (name: string, x: number, z: number, random: () => number, size = 1, sink = 0, tilted = false) => spots.push({
    name, x, z, y: field.heightAt(x, z) - sink, turn: random() * Math.PI * 2, size: size * (0.8 + random() * 0.45), up: tilted ? up.clone() : undefined,
  });
  const pick = (random: () => number, ...names: string[]) => names[Math.floor(random() * names.length)]!;
  const patch = (x: number, z: number, cells: number, seed: number) => tileFbm((x + 2000) / 4000, (z + 2000) / 4000, cells, 3, seed);

  scatter({ minX: -1200, maxX: 1300, minZ: -1400, maxZ: 900 }, 7, 1, (x, z, random) => {
    if (Math.hypot(x, z) < PLANT_CLEARING || clear(x, z)) return;
    const { y: level } = lie(field, x, z, up);
    const height = field.heightAt(x, z);
    const chance = random();
    if (level < 0.62 || river.distanceTo(x, z) < 8) return;
    const woods = Math.min(Math.max((patch(x, z, 26, 3) - 0.36) * 5, 0.06), 0.8);
    const thinning = Math.min(Math.max((CONIFERS_END - height) / 150, 0), 1);
    const kind = random();
    const sink = 0.25 * (1 / level - 1);
    if (chance < woods * thinning) {
      // Pine on steep dry ground, spruce elsewhere, a few birches among them
      const pine = level < 0.8 ? 0.5 : 0.2;
      if (kind < 0.1) add(pick(random, 'birch-1', 'birch-2'), x, z, random, 1, sink);
      else if (kind < 0.1 + pine) add(pick(random, 'pine-1', 'pine-2', 'pine-2', 'pine-3'), x, z, random, 1, sink);
      else if (kind < 0.985) add(pick(random, 'spruce-1', 'spruce-1', 'spruce-2', 'spruce-2', 'spruce-3', 'spruce-4', 'spruce-5'), x, z, random, 1, sink);
      else add('snag-1', x, z, random, 1, sink);
    } else if (chance > 0.95 || (thinning < 1 && chance > 0.75)) {
      add(pick(random, 'birch-2', 'birch-3'), x, z, random, 1, sink);
    }
  });
  // Low things only where the player can go
  scatter({ minX: -450, maxX: 750, minZ: -900, maxZ: 250 }, 5, 2, (x, z, random) => {
    if (Math.hypot(x, z) < 60 || clear(x, z)) return;
    const { y: level } = lie(field, x, z, up);
    const chance = random();
    const low = patch(x, z, 60, 8);
    if (level < 0.7) {
      if (level < 0.6) {
        // Frozen trickles down the faces
        if (chance > 0.07) return;
        const { place, out } = cliffs.faceAt(x, z);
        const rise = new Vector3(-out.x * out.y, 1 - out.y * out.y, -out.z * out.y).normalize();
        spots.push({ name: 'ice-fall-1', x: place.x, y: place.y + 0.3, z: place.z, turn: Math.atan2(out.x, out.z), size: 0.5 + random() * 0.7, up: rise });
      } else if (chance < 0.10) add(pick(random, 'rock-3', 'rock-4', 'rock-2'), x, z, random, 1, 0.4, true);
      else if (chance < 0.14) add('juniper-1', x, z, random, 0.9);
      return;
    }
    const stream = river.distanceTo(x, z);
    if (stream < 7) {
      if (chance < 0.5) add(pick(random, 'rock-1', 'rock-2', 'rock-2', 'rock-3'), x, z, random, 0.35 + random() * 0.55, 0.1, true);
      return;
    }
    if (chance < 0.05) add(pick(random, 'rock-1', 'rock-2', 'rock-2', 'rock-3'), x, z, random, 1, 0.1, true);
    else if (chance < 0.06) add('log-1', x, z, random, 1, 0.05, true);
    else if (chance < 0.075) add('stump-1', x, z, random);
    else if (low > 0.52 && chance < 0.40) add(pick(random, 'scrub-1', 'scrub-2', 'scrub-2', 'juniper-1', 'juniper-2'), x, z, random);
    else if (chance > 0.72) add(pick(random, 'heather-1', 'heather-1', 'grass-1'), x, z, random);
  });
  return spots;
}

/**
 * Rapids where the bed is steep and a calm river elsewhere. Both quiet: by 1943 the power stations took most of the
 * water past the gorge in tunnels. See docs/missions/vemork.md.
 */
export class RiverSound {
  readonly volume = { rapids: 0.4, calm: 0.2 };

  private constructor(private readonly rapids: LineSound, private readonly calm: LineSound) {}

  static async load(sounds: SoundPlayer, river: River): Promise<RiverSound> {
    const flow = async (name: string, share: (rush: number) => number, blend: number, fullVolumeWithin: number, silentBeyond: number) => {
      const recording = await sounds.load(`assets/sounds/sfx/river-${name}.ogg`);
      const points = river.course.map(({ x, z, level, rush }) => ({ x, y: level, z, share: share(rush) }));
      return new LineSound(sounds, recording, { points, spacing: RIVER_STEP, blend, fullVolumeWithin, silentBeyond });
    };
    const [rapids, calm] = await Promise.all([flow('rapids', (rush) => rush, 3, 3, 60), flow('calm', (rush) => 1 - rush * 0.7, 3, 1.5, 15)]);
    return new RiverSound(rapids, calm);
  }

  update(listener: Vector3): void {
    this.rapids.volume = this.volume.rapids;
    this.calm.volume = this.volume.calm;
    this.rapids.update(listener);
    this.calm.update(listener);
  }

  dispose(): void {
    this.rapids.dispose();
    this.calm.dispose();
  }
}
