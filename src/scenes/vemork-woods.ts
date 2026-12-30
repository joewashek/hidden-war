import { Color, DirectionalLight, Fog, HemisphereLight, Vector3 } from 'three';
import { SoundPlayer } from '@lib/audio/SoundPlayer';
import { AmbientLoop } from '@lib/audio/AmbientLoop';
import { BlowingSnow } from '@lib/effects/BlowingSnow';
import { CloudySky } from '@lib/effects/CloudySky';
import { BOOT, CRAWL, SnowPrints } from '@lib/effects/SnowPrints';
import { Snowfall } from '@lib/effects/Snowfall';
import { Wind } from '@lib/effects/Wind';
import { disposePlants, loadPlants } from '@lib/nature/plantModels';
import { steadySun } from '@lib/render/steadySun';
import { FirstPersonController } from '@lib/player/FirstPersonController';
import { RoundObstacleOverlay } from '@lib/player/RoundObstacleOverlay';
import { defineScene } from '@playground/defineScene';
import { WalkMode } from '@playground/WalkMode';
import { landingVolume } from '../game/player/Falls';
import { PlayerSteps } from '../game/player/steps';
import { lie, RiverSound, Valley, VALLEY_LIGHTS as LIGHTS } from '../game/places/valley';
import { NATURE_FILES } from './nature';
import { snow as snowTexture } from './vemork-style/textures';
import { FallRisk } from './viewer/FallRisk';

// The valley at Vemork, to walk around in and to judge the look of. See src/game/places/valley.ts.
const SHADOWS = 70; // metres around the viewer

export default defineScene({
  title: 'Vemork woods',
  async setup(ctx) {
    const { scene, camera, renderer, controls, gui } = ctx;
    const models = await loadPlants(NATURE_FILES);
    const snowMap = snowTexture();
    const valley = await Valley.load({ renderer, models, snowMap });
    const { field, river, cliffs, spots, planting, plants: obstacles, snow, ground: solidGround } = valley;
    const { course } = river;
    const ambient = new HemisphereLight();
    const sun = new DirectionalLight();
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    Object.assign(sun.shadow.camera, { left: -SHADOWS, right: SHADOWS, top: SHADOWS, bottom: -SHADOWS, near: 1, far: 400 });
    sun.shadow.normalBias = 0.06;
    const from = new Vector3(-0.55, 0.62, 0.56).normalize().multiplyScalar(200);
    scene.add(valley, ambient, sun, sun.target);

    const sky = new CloudySky();
    const wind = new Wind({ direction: new Vector3(0.85, 0, -0.5) });
    const flakes = new Snowfall({ count: 26000, box: new Vector3(28, 15, 28), size: 0.03 });
    const drift = new BlowingSnow({ ground: solidGround });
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
    const overlay = new RoundObstacleOverlay(obstacles.all);
    overlay.visible = false;
    scene.add(overlay);
    const player = new FirstPersonController(camera, renderer.domElement, solidGround, {
      limit: field.halfExtent - 5, settings: { maxSlope: 52 },
      obstacles: (position, radius) => {
        obstacles.resolve(position, radius);
        cliffs.resolve(position, radius);
      },
      slowdown: valley.slowdown, clearView: valley.clearView,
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
      if (valley.takesPrints(x, z)) prints.press(x, z, heading - side * 0.8, foot);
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
      valley.arrive(camera);
    };
    const walkFrom = (x: number, z: number, target: Vector3) => {
      walk.start(x, z, target);
      risk.begin(() => walkFrom(x, z, target));
      valley.arrive(camera);
    };
    // The thickest wood on fairly level ground near the crossing
    const trees = spots.filter(({ name }) => /^(spruce|pine|birch)/.test(name));
    let wood = { x: 150, z: -620, near: 0 };
    for (let x = -100; x <= 500; x += 20) {
      for (let z = -800; z <= -450; z += 20) {
        if (lie(field, x, z).y < 0.94) continue;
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
    let water: RiverSound | undefined;
    let disposed = false;
    RiverSound.load(sounds, river).then((loaded) => {
      if (disposed) loaded.dispose();
      else water = loaded;
    }).catch((error: unknown) => console.error(error));
    const waterVolume = { rapids: 0.4, calm: 0.2 };
    const windSound = { volume: 0.12 }; // low, so that the river can still be heard
    let howl: AmbientLoop | undefined;
    sounds.load('assets/sounds/sfx/wind.ogg').then((recording) => {
      if (!disposed) howl = new AmbientLoop(sounds, recording, { trimStart: 2, trimEnd: 2.5, blend: 4 });
    }).catch((error: unknown) => console.error(error));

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
        valley.update(delta, camera, scene.background as Color);
        if (water) {
          Object.assign(water.volume, waterVolume);
          water.update(camera.position);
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
        water?.dispose();
        sounds.dispose();
        walk.dispose();
        risk.dispose();
        overlay.dispose();
        valley.dispose();
        snowMap.dispose();
        disposePlants(models.values());
      },
    };
  },
});
