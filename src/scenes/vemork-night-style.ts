import {
  AdditiveBlending, Color, DoubleSide, FogExp2, HemisphereLight, LatheGeometry, Mesh, MeshBasicMaterial,
  Group, MeshLambertMaterial, PointLight, SphereGeometry, SpotLight, Sprite, SpriteMaterial, Vector2, Vector3,
} from 'three';
import { Floodlights } from '@lib/effects/Floodlights';
import { Snowfall } from '@lib/effects/Snowfall';
import { AmbientLoop } from '@lib/audio/AmbientLoop';
import { LineSound } from '@lib/audio/LineSound';
import { Siren } from '@lib/audio/Siren';
import { SoundPlayer } from '@lib/audio/SoundPlayer';
import { NavGrid } from '@lib/navigation/NavGrid';
import { boxObstacles, type BoxObstacle } from '@lib/player/boxObstacles';
import { FirstPersonController } from '@lib/player/FirstPersonController';
import { lightLevel } from '@lib/stealth/lightLevel';
import { sightBlocker } from '@lib/stealth/lineOfSight';
import { PlayerPresence } from '@lib/stealth/PlayerPresence';
import { SightOverlay } from '@lib/stealth/SightOverlay';
import { ChunkedTerrain } from '@lib/terrain/ChunkedTerrain';
import { HeightField } from '@lib/terrain/HeightField';
import { tileFbm } from '@lib/textures/proceduralTexture';
import { defineScene } from '@playground/defineScene';
import { WalkMode } from '@playground/WalkMode';
import { PlayerSteps } from '../game/player/steps';
import { Guard } from '../game/Guard';
import { Infiltration } from '../game/Infiltration';
import { SoldierModel } from '../game/soldier/Soldier';
import { createBarrels, createBuilding, createFence, DOOR_X } from './vemork-style/building';
import { limb } from './vemork-style/geometry';
import { createPhotoCorner, CRATES } from './vemork-style/photoCorner';
import { glow, snow } from './vemork-style/textures';

// Tests the art direction in CLAUDE.md and sneaking up on a guard. It is not a
// reconstruction. The lamp by the door, falling snow and exact layout are invented. See docs/missions/vemork.md.
const LAMP = new Vector3(DOOR_X + 1.9, 3.45, 0.95);
const LAMP_COLOR = new Color(0xffd3a0);
const NIGHT = new Color(0x080c14);
const FORCING_NOISE = 3; // metres

function snowField(): HeightField {
  const size = 161;
  const spacing = 0.5;
  const samples = new Float32Array(size * size);
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const x = (col - 80) * spacing;
      const z = (row - 80) * spacing;
      // Flat by the walls, rolling further out.
      const away = Math.max(z - 2.5, x - 2.5, 0);
      const open = Math.min(away / 8, 1);
      samples[row * size + col] = (tileFbm(col / 160, row / 160, 7, 3, 5) - 0.45) * 1.7 * open;
    }
  }
  return new HeightField({ samples, size, spacing });
}

export default defineScene({
  title: 'Night stealth test',
  async setup(ctx) {
    const { scene, camera, renderer, controls, gui } = ctx;
    scene.background = NIGHT;
    scene.fog = new FogExp2(NIGHT, 0.028);

    const field = snowField();
    const ground = (x: number, z: number, above = 0) => new Vector3(x, field.heightAt(x, z) + above, z);
    const snowMap = snow();
    snowMap.repeat.set(1 / 6, 1 / 6);
    const barrelSpots = ([[-10.4, 0.9], [-11.05, 1.0], [-10.7, 1.55], [2.6, 6.2], [3.25, 6.35]] as const)
      .map(([x, z]) => [x, field.heightAt(x, z), z] as const);
    // Two looks of the same place: today's, with photo surfaces and props, and the stand-ins it replaced
    const photos = await createPhotoCorner(field, barrelSpots, LAMP);
    const standIns = new Group();
    const plainGround = new MeshLambertMaterial({ map: snowMap });
    const terrain = new ChunkedTerrain(field, {
      material: photos.ground, chunkCells: 40, levels: [{ stride: 1, distance: Infinity }],
    });
    terrain.children.forEach((chunk) => (chunk.receiveShadow = true));
    const { building, doorLeaf } = createBuilding(snowMap);
    standIns.add(building, createBarrels(barrelSpots, snowMap), createFence(-24, 18, 15, (x, z) => field.heightAt(x, z)));
    scene.add(terrain, photos.root, standIns);

    const puff = glow();
    // Light: a faint blue night, and one warm lamp that casts the shadows.
    const night = new HemisphereLight(0x5f7fb5, 0x2c3a55, 0.5);
    const lamp = new SpotLight(LAMP_COLOR, 1, 30, 1.15, 0.65, 2);
    lamp.position.copy(LAMP);
    lamp.target.position.set(LAMP.x + 0.4, 0, LAMP.z + 1.3);
    lamp.castShadow = true;
    lamp.shadow.mapSize.set(1024, 1024);
    lamp.shadow.camera.near = 0.3;
    lamp.shadow.normalBias = 0.03;
    const spill = new PointLight(LAMP_COLOR, 1, 12, 2);
    spill.position.copy(LAMP).add(new Vector3(0, -0.25, 0.1));
    // Stands in for lamplight bouncing off the snow, which lights things from below.
    const bounce = new PointLight(LAMP_COLOR, 1, 9, 1.5);
    bounce.position.set(LAMP.x + 0.2, 1, LAMP.z + 3);
    scene.add(night, lamp, lamp.target, spill, bounce);

    const shade = new Mesh(
      new LatheGeometry([new Vector2(0.27, -0.1), new Vector2(0.2, 0), new Vector2(0.07, 0.07), new Vector2(0.05, 0.16)], 16),
      new MeshLambertMaterial({ color: 0x39423e, side: DoubleSide }),
    );
    shade.position.copy(LAMP).y += 0.1;
    const bracket = new Mesh(
      limb([LAMP.x, LAMP.y + 0.25, 0.1], [LAMP.x, LAMP.y + 0.25, LAMP.z], 0.022, 0.022, 6),
      new MeshLambertMaterial({ color: 0x25292a }),
    );
    const bulb = new Mesh(new SphereGeometry(0.075, 10, 8), new MeshBasicMaterial({ color: 0xfff0cf, fog: false }));
    bulb.position.copy(LAMP).y -= 0.02;
    const halo = new Sprite(new SpriteMaterial({
      map: puff, color: LAMP_COLOR, blending: AdditiveBlending, depthWrite: false, fog: false,
    }));
    halo.position.copy(LAMP).add(new Vector3(0, -0.05, 0.1));
    halo.scale.setScalar(3.2);
    standIns.add(shade, bracket, bulb);
    scene.add(halo);

    const flakes = new Snowfall({ count: 9000, light: { position: LAMP, color: new Color(), range: 4 } });
    scene.add(flakes);

    // Documented: floodlights that lit the whole site if there was an alarm. Their
    // number and places are invented.
    const floodlights = new Floodlights([
      { from: new Vector3(-3, 11.9, 0.9), to: new Vector3(1, 0, 11) },
      { from: new Vector3(-18, 11.9, 0.9), to: new Vector3(-17, 0, 11) },
      { from: new Vector3(0.9, 11.9, -10), to: new Vector3(11, 0, -8) },
    ], puff);
    scene.add(floodlights);

    const settings = { lamp: 1, night: 1, wind: 1, look: 'photos' };
    const applyLook = () => {
      const now = settings.look === 'photos';
      photos.root.visible = now;
      standIns.visible = !now;
      terrain.children.forEach((chunk) => ((chunk as Mesh).material = now ? photos.ground : plainGround));
    };
    applyLook();
    const applyLight = () => {
      lamp.intensity = 75 * settings.lamp;
      spill.intensity = 5 * settings.lamp;
      bounce.intensity = 1.8 * settings.lamp;
      halo.material.opacity = Math.min(0.5 * settings.lamp, 1);
      bulb.visible = photos.bulb.visible = settings.lamp > 0;
      night.intensity = 0.5 * settings.night;
      flakes.lightColor.copy(LAMP_COLOR).multiplyScalar(0.9 * settings.lamp);
    };
    applyLight();

    const obstacles: BoxObstacle[] = [
      { minX: -24, maxX: 0.35, minZ: -16, maxZ: 0.35 },
      { minX: -40, maxX: 40, minZ: 14.95, maxZ: 15.05, seeThrough: true },
      ...CRATES.map(({ x, z }) => ({ minX: x - 0.45, maxX: x + 0.45, minZ: z - 0.4, maxZ: z + 0.4, maxY: 1.05 })),
      ...barrelSpots.map(([x, y, z]) => ({
        minX: x - 0.25, maxX: x + 0.25, minZ: z - 0.25, maxZ: z + 0.25, maxY: y + 0.96,
      })),
    ];
    // He faces along the wall towards the lamp, with open ground behind him.
    const post = { x: -2, z: 2.2, yaw: -1.45 };
    const nav = new NavGrid(obstacles, { halfExtent: 34 });
    const blocksSight = sightBlocker(obstacles, field);
    const soldiers = await SoldierModel.load();
    const guard = new Guard(soldiers, {
      post, ground: field, blocksSight, breath: puff,
      findPath: (from, to) => nav.findPath(from, to),
      // An invented round: the door, along the front, then round the corner.
      patrol: [
        { ...post, wait: 6 },
        { x: -15, z: 3, wait: 4, yaw: -0.6 },
        { ...post, wait: 3, yaw: 0.2 },
        { x: 4, z: 1.5 },
        { x: 3.5, z: -10, wait: 5, yaw: 2 },
        { x: 4, z: 1.5 },
      ],
    });
    scene.add(guard);
    const { sentry } = guard;
    const player = new FirstPersonController(camera, renderer.domElement, field, {
      limit: 34,
      obstacles: boxObstacles([...obstacles, guard.space]),
    });

    const presence = new PlayerPresence();
    const blocksLight = sightBlocker([...obstacles, guard.space], field); // his shadow hides you too
    const lights = [lamp, spill, bounce, night, ...floodlights.lights];
    const lightAt = (point: Vector3) => lightLevel(point, lights, blocksLight);
    const overlay = new SightOverlay(sentry, field, lightAt, blocksSight);
    overlay.visible = false;
    scene.add(overlay);

    let mission: Infiltration | undefined;
    const DOOR = new Vector3(DOOR_X, 0, 0.9);
    const doorDistance = () => Math.hypot(player.motor.position.x - DOOR.x, player.motor.position.z - DOOR.z);
    const atDoor = () => doorDistance() < 1.6;

    const walk = new WalkMode(ctx, player, () => {
      const filled = Math.round(sentry.awareness * 10);
      const sense = [sentry.sees && 'sees you', sentry.hears && 'hears you'].filter(Boolean).join(', ');
      const goal = !mission ? '' : mission.alarm ? 'ALARM: get away until he gives up\n'
        : `Goal: get through the steel door unseen${atDoor() ? '' : ` (${doorDistance().toFixed(0)} m)`}\n`;
      return `${goal}Guard: ${sentry.state} ${'■'.repeat(filled)}${'□'.repeat(10 - filled)} ${sense}\n`
        + `${presence.stance} · light ${Math.round(presence.light * 100)}% · noise ${presence.noise} m · `
        + `${Math.hypot(presence.position.x - sentry.eye.x, presence.position.z - sentry.eye.z).toFixed(1)} m away`;
    });
    let restart: (() => void) | undefined;
    const endMission = () => {
      mission = undefined;
      restart = undefined;
      floodlights.on = false;
      doorLeaf.rotation.y = photos.doorLeaf.rotation.y = 0;
    };
    const walkFrom = (x: number, z: number, patrol: boolean) => {
      endMission();
      guard.reset();
      sentry.patrolling = patrol;
      walk.start(x, z, guardHead);
    };
    const play = (x: number, z: number) => {
      walkFrom(x, z, true);
      mission = new Infiltration();
      restart = () => play(x, z);
    };

    const keys = new AbortController();
    let forcing = false;
    window.addEventListener('keydown', (event) => {
      if (event.repeat || !player.locked) return;
      if (event.code === 'KeyE') forcing = true;
      if (event.code === 'KeyR') restart?.();
    }, { signal: keys.signal });
    window.addEventListener('keyup', (event) => {
      if (event.code === 'KeyE') forcing = false;
    }, { signal: keys.signal });

    const describe = (game: Infiltration): string => {
      const again = '\nPress R to play again';
      if (game.outcome === 'won') {
        const alarms = game.alarms === 0 ? 'without raising the alarm' : `after ${game.alarms} alarm${game.alarms > 1 ? 's' : ''}`;
        return `The door gives way. You're in.\n${Math.round(game.time)} seconds, ${alarms}${again}`;
      }
      if (game.outcome === 'caught') return `Caught${again}`;
      if (game.progress > 0) return `Forcing the door ${Math.round(game.progress * 100)}%`;
      if (atDoor()) return game.alarm ? 'Not with the alarm going' : 'Hold E to force the door';
      return '';
    };

    const sounds = new SoundPlayer(camera);
    const ownSteps = await PlayerSteps.load(sounds);
    player.onStep = (kind) => ownSteps.play('snow', kind, player.stance, presence.speed);
    const guardSteps = { sounds, recordings: ownSteps.recordings.snow, listener: camera.position, silentBeyond: 25 };
    guard.hear(guardSteps);

    // Not waited for: the scene works without it.
    const windSound = { volume: 0.25 }; // low enough to hear the guard's steps over it
    let wind: AmbientLoop | undefined;
    let disposed = false;
    // Documented: loud, steady machinery noise from the factory. How loud it was just here is a guess, and it doesn't
    // make the guard hear less.
    const humSound = { volume: 0.12 };
    let hum: LineSound | undefined;
    sounds.load('assets/sounds/sfx/sfx100v2_loop_machine_01.ogg').then((recording) => {
      const points = [-22, -18, -14, -10, -6, -2].map((x) => ({ x, y: 1.5, z: -3, share: 1 }));
      if (!disposed) hum = new LineSound(sounds, recording, { points, spacing: 4, blend: 0.1, fullVolumeWithin: 4, silentBeyond: 40 });
    }).catch((error: unknown) => console.error(error));
    sounds.load('assets/sounds/sfx/wind.ogg').then((recording) => {
      // The recording fades in and out at its ends.
      if (!disposed) wind = new AmbientLoop(sounds, recording, { trimStart: 2, trimEnd: 2.5, blend: 4 });
    }).catch((error: unknown) => console.error(error));

    const siren = new Siren(sounds);
    let sirenOn = false;

    const look = (from: Vector3, at: Vector3) => {
      endMission();
      walk.stop();
      camera.position.copy(from);
      controls.target.copy(at);
      controls.update();
    };
    const guardHead = ground(post.x, post.z, 1.5);
    const views = {
      wide: () => look(new Vector3(5, 2.4, 11), new Vector3(-4.2, 2.1, 0)),
      door: () => look(new Vector3(-7.6, 1.7, 4.4), new Vector3(-6.9, 1.5, 0)),
      gate: () => look(new Vector3(-4.4, 1.9, 9.5), new Vector3(-6.4, 1.4, 15)),
      guard: () => look(new Vector3(-4.6, 1.65, 5.2), guardHead.clone().setY(1.15)),
      portrait: () => look(new Vector3(-3.6, 1.6, 2.9), guardHead),
      above: () => look(new Vector3(-3, 22, 14), new Vector3(-3, 0, 4)),
      dark: () => play(9, 12),
      barrels: () => play(3.7, 8.4),
      // He stands at his post for these two, to test his senses.
      front: () => walkFrom(-14, 3.6, false),
      behind: () => walkFrom(9, 0.9, false),
    };
    controls.minDistance = 0.5;
    controls.maxDistance = 30;
    controls.maxPolarAngle = Math.PI * 0.52;
    gui.add(settings, 'look', { 'photos and props': 'photos', 'before (stand-ins)': 'before' }).onChange(applyLook);
    gui.add(views, 'wide').name('View: the corner');
    gui.add(views, 'door').name('View: the door');
    gui.add(views, 'gate').name('View: the gate');
    gui.add(views, 'guard').name('View: the guard');
    gui.add(views, 'portrait').name('View: the guard, close');
    gui.add(views, 'above').name('View: from above');
    gui.add(views, 'dark').name('Play: from the dark');
    gui.add(views, 'barrels').name('Play: from the barrels');
    gui.add(views, 'front').name('Practise: in front of him');
    gui.add(views, 'behind').name('Practise: behind him');
    gui.add(sentry, 'patrolling').name('guard patrols').listen();
    gui.add(overlay, 'visible').name('show what he can see');
    gui.add(floodlights, 'on').name('floodlights').listen();
    gui.add(settings, 'lamp', 0, 2).onChange(applyLight);
    gui.add(settings, 'night', 0, 4).name('night light').onChange(applyLight);
    gui.add(settings, 'wind', 0, 4);
    gui.add(sounds, 'volume', 0, 2);
    gui.add(windSound, 'volume', 0, 1).name('wind volume');
    gui.add(humSound, 'volume', 0, 1).name('factory hum');
    gui.add(guardSteps, 'silentBeyond', 5, 60).name('hear guard up to (m)');
    const senses = gui.addFolder('Guard senses').close();
    senses.add(sentry.settings, 'litRange', 5, 60);
    senses.add(sentry.settings, 'darkRange', 1, 30);
    senses.add(sentry.settings, 'litAngle', 20, 90);
    senses.add(sentry.settings, 'darkAngle', 10, 90);
    senses.add(sentry.settings, 'patrolSpeed', 0.3, 3);
    senses.add(sentry.settings, 'chaseSpeed', 1, 8);
    senses.add(presence.settings, 'walk', 0, 20).name('walking noise (m)');
    senses.add(presence.settings, 'run', 0, 30).name('running noise (m)');
    senses.add(presence.settings, 'crouch', 0, 10).name('crouching noise (m)');
    gui.add({ triangles: guard.soldier.triangles }, 'triangles').name('guard triangles').disable();
    views.wide();

    let time = 0;
    return {
      update(delta) {
        time += delta;
        walk.update(delta);
        if (walk.active) {
          presence.update(delta, player.motor, player.stance);
          const middle = presence.body[Math.floor(presence.body.length / 2)]!;
          presence.light = lightAt(middle);
          if (mission?.working) presence.noise = Math.max(presence.noise, FORCING_NOISE);
        }
        const over = mission !== undefined && mission.outcome !== 'playing';
        guard.update(delta, walk.active ? presence : undefined, over);
        if (mission) {
          mission.update(delta, {
            atDoor: atDoor(), forcing: forcing && player.locked,
            guard: {
              state: sentry.state, sees: sentry.sees,
              distance: Math.hypot(presence.position.x - sentry.eye.x, presence.position.z - sentry.eye.z),
            },
          });
          floodlights.on = mission.alarm;
          walk.frozen = mission.outcome !== 'playing';
          walk.message = describe(mission);
          if (mission.outcome === 'won') {
            doorLeaf.rotation.y += (1.3 - doorLeaf.rotation.y) * Math.min(delta * 3, 1);
            photos.doorLeaf.rotation.y = doorLeaf.rotation.y;
          }
        }
        floodlights.update(delta);
        const alarm = mission?.alarm ?? false;
        if (alarm !== sirenOn) siren.on = sirenOn = alarm;

        if (overlay.visible) overlay.update(walk.active ? presence : { stance: 'standing', speed: 1 });
        const gust = settings.wind * (1 + 0.5 * Math.sin(time * 0.7) + 0.3 * Math.sin(time * 1.9));
        flakes.velocity.set(1.6 * gust, -1.5, 0.5 * gust);
        flakes.update(delta, camera.position);
        if (hum) {
          hum.volume = humSound.volume;
          hum.update(camera.position);
        }
        wind?.setVolume(windSound.volume * Math.sqrt(Math.max(settings.wind * 0.7 + gust * 0.3, 0)));
      },
      dispose() {
        walk.dispose();
        keys.abort();
        siren.dispose();
        disposed = true;
        wind?.dispose();
        hum?.dispose();
        sounds.dispose();
        terrain.dispose();
        plainGround.dispose();
        photos.dispose();
        guard.dispose();
        soldiers.dispose();
      },
    };
  },
});
