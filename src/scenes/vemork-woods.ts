import { Color, DirectionalLight, Fog, HemisphereLight, Vector3 } from 'three';
import { LineSound } from '@lib/audio/LineSound';
import { SoundPlayer } from '@lib/audio/SoundPlayer';
import { AmbientLoop } from '@lib/audio/AmbientLoop';
import { BlowingSnow } from '@lib/effects/BlowingSnow';
import { CloudySky } from '@lib/effects/CloudySky';
import { BOOT, CRAWL, SnowPrints } from '@lib/effects/SnowPrints';
import { Snowfall } from '@lib/effects/Snowfall';
import { Wind } from '@lib/effects/Wind';
import { plantObstacles } from '@lib/nature/plantObstacles';
import { Planting, type Spot } from '@lib/nature/Planting';
import { disposePlants, loadPlants } from '@lib/nature/plantModels';
import { scatter } from '@lib/nature/scatter';
import { steadySun } from '@lib/render/steadySun';
import { FirstPersonController } from '@lib/player/FirstPersonController';
import { RoundObstacleOverlay } from '@lib/player/RoundObstacleOverlay';
import { RoundObstacles } from '@lib/player/roundObstacles';
import { CliffFaces } from '@lib/terrain/CliffFaces';
import { Mountains } from '@lib/terrain/Mountains';
import { River, RIVER_STEP, riverCourse } from '@lib/terrain/River';
import { rockySnow } from '@lib/terrain/rockySnow';
import { rock as rockTexture } from '@lib/textures/rock';
import { ChunkedTerrain } from '@lib/terrain/ChunkedTerrain';
import { loadHeightField } from '@lib/terrain/HeightField';
import { tileFbm } from '@lib/textures/proceduralTexture';
import { defineScene } from '@playground/defineScene';
import { WalkMode } from '@playground/WalkMode';
import { landingVolume } from '../game/player/Falls';
import { BUSH_SPEED, plantRule } from '../game/nature/plantRules';
import { PlayerSteps } from '../game/player/steps';
import { NATURE_FILES } from './nature';
import { snow as snowTexture } from './vemork-style/textures';
import { FallRisk } from './viewer/FallRisk';

// The real shape of the valley with trees on it. Which plants grow there is documented, but every single
// tree, bush and rock stands where we put it, and how thick the woods were in 1943 is a guess.
// See docs/missions/vemork.md.
// The night of the raid was overcast, pitch dark and mild, with a strong, gusting wind. Snowfall that night is our choice.
const LIGHTS = {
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
const SHADOWS = 70; // metres around the viewer
const CONIFERS_END = 900; // metres above the sea, documented
const PLANT_CLEARING = 130;
const RIVER_HALF_WIDTH = 3.6;
const STEEPEST_SNOW = 0.66; // of the upward part of the slope's normal; steeper is rock
const WADING_SPEED = 0.55;

export default defineScene({
  title: 'Vemork woods',
  async setup(ctx) {
    const { scene, camera, renderer, controls, gui } = ctx;
    const [measured, wide, models, line] = await Promise.all([
      loadHeightField('assets/terrain/vemork.json'), loadHeightField('assets/terrain/vemork-mountains.json'), loadPlants(NATURE_FILES),
      fetch('assets/terrain/vemork-river.json').then((file) => file.json() as Promise<{ points: [number, number, number][] }>),
    ]);
    const snowMap = snowTexture();
    const rockMap = rockTexture();
    // Narrow, as most of the water ran through tunnels. See docs/missions/vemork.md.
    const course = riverCourse(line.points, RIVER_HALF_WIDTH);
    const field = measured.withChannel(course);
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
    scene.add(mountains, terrain, cliffs, river);

    const up = new Vector3();
    const lie = (x: number, z: number) => up.set(field.heightAt(x - 2, z) - field.heightAt(x + 2, z), 4, field.heightAt(x, z - 2) - field.heightAt(x, z + 2)).normalize();
    const spots: Spot[] = [];
    const add = (name: string, x: number, z: number, random: () => number, size = 1, sink = 0, tilted = false) => spots.push({
      name, x, z, y: field.heightAt(x, z) - sink, turn: random() * Math.PI * 2, size: size * (0.8 + random() * 0.45), up: tilted ? up.clone() : undefined,
    });
    const pick = (random: () => number, ...names: string[]) => names[Math.floor(random() * names.length)]!;
    const patch = (x: number, z: number, cells: number, seed: number) => tileFbm((x + 2000) / 4000, (z + 2000) / 4000, cells, 3, seed);

    scatter({ minX: -1200, maxX: 1300, minZ: -1400, maxZ: 900 }, 7, 1, (x, z, random) => {
      if (Math.hypot(x, z) < PLANT_CLEARING) return;
      const { y: level } = lie(x, z);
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
      if (Math.hypot(x, z) < 60) return;
      const { y: level } = lie(x, z);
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

    const snow = { value: 0.55 };
    const planting = new Planting({ models, renderer, snow }, spots);
    const ambient = new HemisphereLight();
    const sun = new DirectionalLight();
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    Object.assign(sun.shadow.camera, { left: -SHADOWS, right: SHADOWS, top: SHADOWS, bottom: -SHADOWS, near: 1, far: 400 });
    sun.shadow.normalBias = 0.06;
    const from = new Vector3(-0.55, 0.62, 0.56).normalize().multiplyScalar(200);
    scene.add(planting, ambient, sun, sun.target);

    const sky = new CloudySky();
    const wind = new Wind({ direction: new Vector3(0.85, 0, -0.5) });
    const flakes = new Snowfall({ count: 26000, box: new Vector3(28, 15, 28), size: 0.03 });
    const drift = new BlowingSnow({ ground: { heightAt: (x, z) => Math.max(field.heightAt(x, z), river.iceAt(x, z)) } });
    scene.add(sky, flakes, drift);

    const settings = { light: 'overcast night' as keyof typeof LIGHTS, snowfall: 0.35, wind: 4 };
    const relight = () => {
      const light = LIGHTS[settings.light];
      scene.background = new Color(light.sky);
      // Falling snow hides what is far off
      scene.fog = new Fog(light.sky, light.fog[0], light.fog[1] * (1 - settings.snowfall) ** 1.2 + 500 * settings.snowfall);
      sky.setColors({ horizon: new Color(light.sky), dark: new Color(light.dark), light: new Color(light.clouds) });
      flakes.color.set(light.flakes);
      drift.color.set(light.flakes);
      flakes.amount = settings.snowfall;
      ambient.color.set(light.above);
      ambient.groundColor.set(light.below);
      ambient.intensity = light.level;
      sun.color.set(light.color);
      sun.intensity = light.strength;
    };
    relight();

    camera.far = 40000;
    camera.near = 0.3;
    controls.maxDistance = 3000;
    const obstacles = new RoundObstacles(plantObstacles(spots, models, field, plantRule, BUSH_SPEED));
    const overlay = new RoundObstacleOverlay(obstacles.all);
    overlay.visible = false;
    scene.add(overlay);
    const solidGround = { heightAt: (x: number, z: number) => Math.max(field.heightAt(x, z), river.iceAt(x, z)) };
    const player = new FirstPersonController(camera, renderer.domElement, solidGround, {
      limit: field.halfExtent - 5, settings: { maxSlope: 52 },
      obstacles: (position, radius) => {
        obstacles.resolve(position, radius);
        cliffs.resolve(position, radius);
      },
      slowdown: (at) => Math.min(obstacles.slowdown(at), river.inWater(at.x, at.y, at.z) ? WADING_SPEED : 1),
    });
    const sounds = new SoundPlayer(camera);
    // Prints in the snow. Only to look at: nobody follows them.
    const boots = new SnowPrints({ ground: solidGround, shape: BOOT, most: 1500 });
    const trough = new SnowPrints({ ground: solidGround, shape: CRAWL, most: 300 });
    scene.add(boots, trough);
    const press = (prints: SnowPrints, side: number, foot: 'left' | 'right') => {
      const heading = camera.rotation.y;
      const x = player.motor.position.x + Math.cos(heading) * side;
      const z = player.motor.position.z - Math.sin(heading) * side;
      if (!river.isBare(x, z) && lie(x, z).y > STEEPEST_SNOW) prints.press(x, z, heading - side * 0.8, foot);
    };
    let left = false;
    const stepSound = { volume: 1 };
    let steps: PlayerSteps | undefined;
    PlayerSteps.load(sounds).then((loaded) => (steps = loaded)).catch((error: unknown) => console.error(error));
    player.onStep = (kind) => {
      const { position, velocity } = player.motor;
      steps?.play(river.isBare(position.x, position.z) ? 'wet' : 'snow', kind, player.stance, Math.hypot(velocity.x, velocity.z), stepSound.volume * (kind === 'land' ? landingVolume(player.motor.fallen) : 1));
      if (player.stance === 'prone') press(trough, 0, 'right');
      else if (kind === 'land') {
        press(boots, -0.12, 'left');
        press(boots, 0.12, 'right');
      } else {
        left = !left;
        press(boots, left ? -0.1 : 0.1, left ? 'left' : 'right');
      }
    };
    const walk = new WalkMode(ctx, player, () => {
      const { near, far } = planting.drawn;
      const bush = obstacles.slowdown(player.motor.position) < 1 ? ' · pushing through' : river.inWater(...player.motor.position.toArray()) ? ' · wading' : '';
      return `${player.stance}${bush} · ${near} things in full shape, ${far} trees as pictures${risk.status}`;
    });
    const risk = new FallRisk(renderer.domElement, player, walk);
    const ground = (x: number, z: number, above = 0) => new Vector3(x, field.heightAt(x, z) + above, z);
    const look = (at: Vector3, target: Vector3) => {
      walk.stop();
      camera.position.copy(at);
      controls.target.copy(target);
      controls.update();
      terrain.update(camera.position, Infinity);
      cliffs.update(camera.position, Infinity);
    };
    const walkFrom = (x: number, z: number, target: Vector3) => {
      walk.start(x, z, target);
      risk.begin(() => walkFrom(x, z, target));
      terrain.update(camera.position, Infinity);
      cliffs.update(camera.position, Infinity);
    };
    // The thickest wood on fairly level ground near the crossing
    const trees = spots.filter(({ name }) => /^(spruce|pine|birch)/.test(name));
    let wood = { x: 150, z: -620, near: 0 };
    for (let x = -100; x <= 500; x += 20) {
      for (let z = -800; z <= -450; z += 20) {
        if (lie(x, z).y < 0.94) continue;
        const away = trees.map((tree) => Math.hypot(tree.x - x, tree.z - z));
        const near = Math.min(...away) < 3 ? 0 : away.filter((distance) => distance < 30).length;
        if (near > wood.near) wood = { x, z, near };
      }
    }
    /** On the ice where the river is this far east. */
    const onRiver = (east: number, above: number) => {
      const { x, z, level } = course.find((point) => point.x >= east)!;
      return new Vector3(x, level + above + 0.13, z);
    };
    // Rapids where the bed is steep and a calm river elsewhere. Both quiet: by 1943 the power stations took most of the
    // water past the gorge in tunnels. See docs/missions/vemork.md.
    const waterVolume = { rapids: 0.4, calm: 0.2 };
    const water: Partial<Record<keyof typeof waterVolume, LineSound>> = {};
    let disposed = false;
    const flow = (name: keyof typeof waterVolume, share: (rush: number) => number, blend: number, fullVolumeWithin: number, silentBeyond: number) =>
      sounds.load(`assets/sounds/sfx/river-${name}.ogg`).then((recording) => {
        if (disposed) return;
        const points = river.course.map(({ x, z, level, rush }) => ({ x, y: level, z, share: share(rush) }));
        water[name] = new LineSound(sounds, recording, { points, spacing: RIVER_STEP, blend, fullVolumeWithin, silentBeyond });
      }).catch((error: unknown) => console.error(error));
    const windSound = { volume: 0.12 }; // low, so that the river can still be heard
    let howl: AmbientLoop | undefined;
    sounds.load('assets/sounds/sfx/wind.ogg').then((recording) => {
      if (!disposed) howl = new AmbientLoop(sounds, recording, { trimStart: 2, trimEnd: 2.5, blend: 4 });
    }).catch((error: unknown) => console.error(error));
    void flow('rapids', (rush) => rush, 3, 3, 60);
    void flow('calm', (rush) => 1 - rush * 0.7, 3, 1.5, 15);

    const views = {
      gorge: () => look(ground(150, -470, 12), ground(0, 0, -20)),
      wood: () => look(ground(wood.x, wood.z, 1.7), ground(wood.x - 6, wood.z + 14, 3)),
      river: () => look(onRiver(212, 1.7), onRiver(270, 0)),
      cliff: () => look(ground(326, -250, 1.7), ground(306, -290, -6)),
      mountains: () => look(ground(-250, -450, 60), ground(2000, 0, 420)),
      valley: () => look(ground(700, -700, 220), ground(-150, -150)),
      walkWood: () => walkFrom(wood.x, wood.z, ground(0, 0)),
      walkNorth: () => walkFrom(150, -620, ground(0, 0)),
      walkFloor: () => walkFrom(200, -248, ground(0, 0)),
      walkRiver: () => walkFrom(onRiver(212, 0).x, onRiver(212, 0).z, onRiver(270, 1)),
      walkCalm: () => walkFrom(onRiver(1130, 0).x, onRiver(1130, 0).z, onRiver(1080, 1)),
    };
    gui.add(views, 'gorge').name('View: across the gorge');
    gui.add(views, 'wood').name('View: in the wood');
    gui.add(views, 'river').name('View: at the river');
    gui.add(views, 'cliff').name('View: below a cliff');
    gui.add(views, 'mountains').name('View: the mountains');
    gui.add(views, 'valley').name('View: the valley');
    gui.add(views, 'walkWood').name('Walk: in the wood');
    gui.add(views, 'walkNorth').name('Walk: north side');
    gui.add(views, 'walkFloor').name('Walk: gorge floor');
    gui.add(views, 'walkRiver').name('Walk: on the river, rapids');
    gui.add(views, 'walkCalm').name('Walk: on the river, calm');
    gui.add(snow, 'value', 0, 1, 0.05).name('snow on the trees').onChange(() => planting.retake());
    gui.add(overlay, 'visible').name('show what is solid');
    gui.add(settings, 'light', Object.keys(LIGHTS)).onChange(relight);
    gui.add(settings, 'snowfall', 0, 1, 0.05).onChange(relight);
    gui.add(settings, 'wind', 0, 10, 0.5).name('wind (m/s)');
    gui.add(stepSound, 'volume', 0, 2).name('step volume');
    gui.add(windSound, 'volume', 0, 1).name('wind volume');
    gui.add(waterVolume, 'rapids', 0, 2).name('rapids volume');
    gui.add(waterVolume, 'calm', 0, 2).name('calm water volume');
    gui.add({ credit: '©Kartverket, CC BY 4.0' }, 'credit').name('elevation data').disable();
    views.gorge();

    return {
      update(delta) {
        walk.update(delta);
        risk.update(delta);
        terrain.update(camera.position);
        cliffs.update(camera.position);
        river.update(delta, scene.background as Color);
        for (const name of ['rapids', 'calm'] as const) {
          const sound = water[name];
          if (!sound) continue;
          sound.volume = waterVolume[name];
          sound.update(camera.position);
        }
        wind.speed = settings.wind;
        wind.update(delta);
        sky.update(delta, wind.velocity);
        flakes.velocity.set(wind.velocity.x, -1.1, wind.velocity.z);
        flakes.update(delta, camera.position);
        drift.update(delta, camera.position, wind.velocity, Math.min(Math.max((wind.velocity.length() - 2) / 5, 0), 1) * 0.8);
        // Light snow fills a print in about ten minutes, heavy snow in three
        for (const prints of [boots, trough]) prints.update(delta, settings.snowfall / 200);
        howl?.setVolume(windSound.volume * Math.sqrt(settings.wind / 4) * (0.45 + 0.9 * wind.gust));
        planting.update(camera);
        overlay.update(camera.position);
        steadySun(sun, from, camera.position);
      },
      dispose() {
        disposed = true;
        howl?.dispose();
        sky.dispose();
        boots.dispose();
        trough.dispose();
        drift.dispose();
        flakes.geometry.dispose();
        flakes.material.dispose();
        for (const sound of Object.values(water)) sound.dispose();
        sounds.dispose();
        walk.dispose();
        risk.dispose();
        planting.dispose();
        overlay.dispose();
        terrain.dispose();
        mountains.dispose();
        cliffs.dispose();
        river.dispose();
        for (const thing of [earth, snowMap, rockMap]) thing.dispose();
        disposePlants(models.values());
      },
    };
  },
});
