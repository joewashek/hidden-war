import { Color, DirectionalLight, Fog, HemisphereLight, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { AmbientLoop } from '@lib/audio/AmbientLoop';
import { LineSound } from '@lib/audio/LineSound';
import { Siren } from '@lib/audio/Siren';
import { SoundPlayer } from '@lib/audio/SoundPlayer';
import { Blood } from '@lib/effects/Blood';
import { BlowingSnow } from '@lib/effects/BlowingSnow';
import { BurningFuse } from '@lib/effects/BurningFuse';
import { CloudySky } from '@lib/effects/CloudySky';
import { BOOT, SnowPrints } from '@lib/effects/SnowPrints';
import { Snowfall } from '@lib/effects/Snowfall';
import { Wind } from '@lib/effects/Wind';
import type { NavPoint } from '@lib/navigation/NavGrid';
import { disposePlants, loadPlants } from '@lib/nature/plantModels';
import { boxObstacles } from '@lib/player/boxObstacles';
import { FirstPersonController } from '@lib/player/FirstPersonController';
import { steadySun } from '@lib/render/steadySun';
import { lightLevel } from '@lib/stealth/lightLevel';
import { sightBlocker } from '@lib/stealth/lineOfSight';
import { PlayerPresence } from '@lib/stealth/PlayerPresence';
import type { SentryTarget } from '@lib/stealth/Sentry';
import { HurtFlash } from '@lib/ui/HurtFlash';
import { defineScene } from '@playground/defineScene';
import { WalkMode } from '@playground/WalkMode';
import { Arms } from '../game/arms/Arms';
import { HandsOn } from '../game/arms/HandsOn';
import { loadWeaponSounds } from '../game/arms/loadWeaponSounds';
import { BlastFeel } from '../game/blasts/BlastFeel';
import { BLASTS } from '../game/blasts/blasts';
import { Explosions } from '../game/blasts/Explosions';
import { FuseSound } from '../game/blasts/FuseSound';
import { fuseEnd, fusePath, LAID } from '../game/blasts/laidCharge';
import { Guard } from '../game/Guard';
import { Bullets } from '../game/gunfire/Bullets';
import { Gunfire } from '../game/gunfire/Gunfire';
import { HitSounds } from '../game/gunfire/HitSounds';
import { ReturnFire } from '../game/gunfire/ReturnFire';
import { GUARDS, MAX_SLOPE, navigation } from '../game/missions/vemorkGuards';
import {
  awayFrom, CHARGE as CHARGE_AT, createObstacles, DOOR, FLOOR, GATE, HALT, HOUSES, inRoom, inTunnel, line, shapeGround, START, TUNNEL, WINDOW, withFloors, type Barrier,
} from '../game/missions/vemorkLayout';
import { createSite } from '../game/missions/vemorkSite';
import { RiverSound, Valley, VALLEY_LIGHTS } from '../game/places/valley';
import { Falls, landingVolume } from '../game/player/Falls';
import { Health } from '../game/player/Health';
import { PlayerSteps } from '../game/player/steps';
import { Raid } from '../game/Raid';
import { SoldierModel } from '../game/soldier/Soldier';
import { Takedown } from '../game/Takedown';
import { NATURE_FILES } from './nature';
import { glow, snow as snowTexture } from './vemork-style/textures';
import { weaponControls } from './viewer/weaponControls';

// The raid on Vemork from the gorge to the escape, with the plant in plain blocks. What is documented and what is made
// up is in docs/missions/vemork.md. See docs/vemork-plan.md, step 2.
const TASKS = ['gate', 'inside', 'charge', 'fuse'] as const;
type Job = (typeof TASKS)[number];
/** Where the player starts again after failing: the last of these they reached. */
const PLACES = ['gorge', 'river', 'railway', 'gate', 'yard', 'room'] as const;
type Place = (typeof PLACES)[number];
const NAMES: Record<Place, string> = {
  gorge: 'PLAY: the whole raid', river: 'Play: from the river', railway: 'Play: from the railway', gate: 'Play: from the gate', yard: 'Play: from inside the fence', room: 'Play: from the cell room',
};
const LIGHT = VALLEY_LIGHTS['overcast night'];
const GUNS = ['thompson', 'colt', 'knife'];
const FUSE_SECONDS = 30; // documented
const SHADOWS = 60; // metres around the viewer
const SHOT_HEARD = 90; // metres
const BLAST_HEARD = 60;
const SHOVE_HEARD = 9;
const THROUGH_WALLS = 0.35;
const SAFE = 9; // metres from the charge, and out of the building
const CHARGE = new Vector3(CHARGE_AT.x, CHARGE_AT.y, CHARGE_AT.z);
const OPENINGS = [
  { place: new Vector3(WINDOW.x, FLOOR + 1.3, WINDOW.z - 0.7), out: new Vector3(0, 0, -1) }, { place: new Vector3(DOOR.x + 0.7, FLOOR + 1.3, DOOR.z), out: new Vector3(1, 0, 0) },
];
const WEST = Math.PI / 2; // yaw of someone who looks that way
const SOUTH = Math.PI;
const EAST = -Math.PI / 2;

export default defineScene({
  title: 'Vemork mission (grey box)',
  async setup(ctx) {
    const { scene, camera, renderer, controls, gui } = ctx;
    const snowMap = snowTexture();
    const puff = glow();
    const loader = new GLTFLoader();
    const models = await loadPlants(NATURE_FILES);
    const railway = await fetch('assets/terrain/vemork-railway.json').then((file) => file.json() as Promise<{ points: [number, number, number][] }>).then(({ points }) => points.map(([x, z]): NavPoint => ({ x, z })));
    const roads = [line('Road from the bridge'), line('Road past the factory')];
    const clear = (x: number, z: number) => (x > -70 && x < 176 && z > -100 && z < 52)
      || HOUSES.some((house) => x > house.minX - 3 && x < house.maxX + 3 && z > house.minZ - 3 && z < house.maxZ + 3)
      || Math.hypot(x - START.x, z - START.z) < 4 || awayFrom(railway, x, z) < 3.5 || roads.some((road) => awayFrom(road, x, z) < 3.5) || awayFrom(line('Fence'), x, z) < 2;
    const [valley, soldiers, arms, chargeFile, cellFile] = await Promise.all([
      Valley.load({ renderer, models, snowMap, shape: shapeGround, clear }), SoldierModel.load(),
      Arms.load({ sleeves: ['sleeves-snowsuit'], gloves: ['gloves-wool'], held: GUNS, tools: ['cutters', 'charge', 'matches'] }),
      loader.loadAsync('assets/models/charge.glb'), loader.loadAsync('assets/models/cell.glb'),
    ]);
    const { field, river } = valley;
    const ground = withFloors(valley.ground);
    const obstacles = createObstacles(valley.ground);
    const site = createSite(ground, railway, cellFile.scene, puff);

    const background = new Color(LIGHT.sky);
    const snowfall = 0.35;
    scene.background = background;
    scene.fog = new Fog(LIGHT.sky, LIGHT.fog[0], LIGHT.fog[1] * (1 - snowfall) ** 1.2 + 500 * snowfall);
    const night = new HemisphereLight(LIGHT.above, LIGHT.below, LIGHT.level);
    const moon = new DirectionalLight(LIGHT.color, LIGHT.strength);
    moon.castShadow = true;
    moon.shadow.mapSize.set(2048, 2048);
    Object.assign(moon.shadow.camera, { left: -SHADOWS, right: SHADOWS, top: SHADOWS, bottom: -SHADOWS, near: 1, far: 400 });
    moon.shadow.normalBias = 0.06;
    const moonFrom = new Vector3(-0.55, 0.62, 0.56).normalize().multiplyScalar(200);
    const sky = new CloudySky();
    sky.setColors({ horizon: background, dark: new Color(LIGHT.dark), light: new Color(LIGHT.clouds) });
    const wind = new Wind({ speed: 4, direction: new Vector3(0.85, 0, -0.5) });
    const flakes = new Snowfall({ count: 16000, box: new Vector3(28, 15, 28), size: 0.03 });
    flakes.color.set(LIGHT.flakes);
    flakes.amount = snowfall;
    const drift = new BlowingSnow({ ground: valley.ground });
    drift.color.set(LIGHT.flakes);
    arms.wear('sleeves', 'sleeves-snowsuit');
    arms.wear('gloves', 'gloves-wool');
    scene.add(valley, site.root, night, moon, moon.target, sky, flakes, drift, arms);

    // Guards
    const ways = navigation(ground, obstacles);
    const blocksSight = sightBlocker(obstacles.all, ground);
    const guards = GUARDS.map((plan) => new Guard(soldiers, { ...plan, ground, blocksSight, breath: puff, findPath: ways.findPath }));
    scene.add(...guards);
    const standing = () => guards.filter((guard) => !guard.down);

    // The player
    const presence = new PlayerPresence();
    const blocksLight = sightBlocker([...obstacles.all, ...guards.map(({ space }) => space)], ground);
    const lamps = [night, ...site.lights];
    const roofed = ({ x, z }: NavPoint) => inRoom(x, z) || inTunnel(x, z);
    const surfaceAt = (x: number, z: number) => (roofed({ x, z }) ? 'concrete' : 'snow');
    const walls = boxObstacles([...obstacles.all, ...guards.map(({ space }) => space)]);
    const player = new FirstPersonController(camera, renderer.domElement, ground, {
      limit: field.halfExtent - 5, settings: { maxSlope: MAX_SLOPE }, slowdown: valley.slowdown, clearView: valley.clearView,
      obstacles: (position, radius) => {
        valley.plants.resolve(position, radius);
        valley.cliffs.resolve(position, radius);
        walls(position, radius);
      },
    });
    const feet = player.motor.position;

    // The charge
    const charge = chargeFile.scene;
    charge.traverse((part) => (part.castShadow = part.receiveShadow = true));
    const explosions = new Explosions(ground);
    const fuse = new BurningFuse({ path: fusePath(CHARGE), seconds: FUSE_SECONDS, sparks: explosions.sparks, smoke: explosions.smoke });
    const gunfire = new Gunfire({ ground, isSoft: (x, z) => !roofed({ x, z }) });
    const boots = new SnowPrints({ ground: valley.ground, shape: BOOT, most: 900 });
    const blood = new Blood({ ground, mist: gunfire.smoke });
    scene.add(charge, explosions, fuse, gunfire, boots, blood);

    // Sounds
    const sounds = new SoundPlayer(camera);
    const [playGun, hits, steps, feel, hiss, hum, howl, water] = await Promise.all([
      loadWeaponSounds(sounds, [...GUNS, 'rifle'], ['cut', 'shove', 'placeCharge', 'lightFuse', 'silence']), HitSounds.load(sounds), PlayerSteps.load(sounds), BlastFeel.load(camera, sounds, ['charge']), FuseSound.load(sounds),
      // Loud, steady machinery is documented. It comes from the power station and the factory.
      sounds.load('assets/sounds/sfx/sfx100v2_loop_machine_01.ogg').then((recording) => new LineSound(sounds, recording, {
        points: [{ x: 0, y: 558, z: -4, share: 1 }, { x: 40, y: 558, z: -4, share: 1 }, { x: 20, y: 552, z: -50, share: 1 }], spacing: 100, blend: 0.1, fullVolumeWithin: 14, silentBeyond: 190,
      })),
      sounds.load('assets/sounds/sfx/wind.ogg').then((recording) => new AmbientLoop(sounds, recording, { trimStart: 2, trimEnd: 2.5, blend: 4 })),
      RiverSound.load(sounds, river),
    ]);
    for (const guard of guards) guard.hear({ sounds, sets: steps.sets, surfaceAt, listener: camera.position, silentBeyond: 25 });
    const siren = new Siren(sounds);

    // Weapons
    const { wishes, dispose: stopListening } = weaponControls(player, arms, GUNS, (gun) => arms.take(gun));
    arms.hold('thompson');
    arms.onSound = (cue) => playGun(cue, 1);
    arms.onKick = (up, left) => { if (walk.active) player.turn(up, left); };
    arms.onCase = (thrown) => gunfire.eject(thrown);
    const bullets = new Bullets({ gunfire, solid: site.solid, men: guards, player: presence, trunks: valley.plants.all, ground, groundIs: surfaceAt, sounds: hits });
    let shotHeard = false;
    arms.onShot = (shot) => {
      shotHeard = true;
      bullets.fire(shot);
    };

    // The raid
    const hands = new HandsOn(arms, player, camera);
    const takedown = new Takedown({ arms, hands, camera, feet, guards, blood, blocksSight });
    let raid: Raid<Job> | undefined;
    let reached: Place = 'gorge';
    const health = new Health();
    const falls = new Falls(player.motor, health);
    const hurt = new HurtFlash(renderer.domElement);
    const showWound = () => {
      hurt.hit();
      hurt.lasting = (health.wounds / health.most) * 0.6;
    };
    const returnFire = new ReturnFire({
      guards, bullets, playSound: playGun, hits, ears: camera.position,
      onFired: () => (shotHeard = true),
      onHit: () => {
        health.hurt();
        showWound();
        if (!hands.busy) player.turn(0.03 + Math.random() * 0.03, (Math.random() - 0.5) * 0.12);
        if (health.down) raid?.shot();
      },
    });

    /** Seconds since each gave way, or -1 while it is shut. */
    const opened: Record<Barrier, number> = { gate: -1, window: -1, door: -1 };
    const drawn: Partial<Record<Barrier, number>> = {};
    let forcing: Barrier = 'window';
    const setOpen = (barrier: Barrier, since: number) => {
      opened[barrier] = since;
      obstacles.open(barrier, since >= 0);
      ways.changed();
    };
    const lay = () => {
      charge.position.copy(CHARGE).add(LAID.offset);
      charge.quaternion.copy(LAID.turn);
      charge.visible = true;
      fuse.reset();
    };
    const reset = () => {
      raid = undefined;
      hands.cancel();
      for (const barrier of ['gate', 'window', 'door'] as const) setOpen(barrier, -1);
      site.chain(true);
      site.bulb(true);
      charge.visible = false;
      fuse.reset();
      fuse.destroy(); // not there yet
      for (const cell of site.cells) cell.mend();
      for (const guard of guards) guard.reset();
      takedown.reset();
      health.reset();
      hurt.clear();
      explosions.wipe();
      gunfire.clearMarks();
    };
    const blowUp = () => {
      const safe = !roofed(feet) && feet.distanceTo(CHARGE) > SAFE;
      // One charge is laid by hand here; the real team laid one on each of the 18 cells.
      for (const cell of site.cells) cell.break(cell.position.clone().add(new Vector3(0, 0.55, 0.16)), BLASTS.charge.force);
      for (const barrier of ['window', 'door'] as const) if (opened[barrier] < 0) setOpen(barrier, 0);
      explosions.explode(BLASTS.charge, CHARGE, OPENINGS);
      feel.explode('charge', CHARGE, !inRoom(feet.x, feet.z));
      charge.visible = false;
      fuse.destroy();
      site.bulb(false);
      raid?.blast(safe);
      const at = new Vector3(DOOR.x + 3, FLOOR, DOOR.z);
      const noise: SentryTarget = { position: at, body: [at.clone().setY(-50)], stance: 'standing', speed: 0, noise: BLAST_HEARD, light: 0 };
      for (const guard of standing()) {
        guard.sentry.update(0.001, noise, () => true);
        if (guard.sentry.hears) guard.takeUpArms();
      }
    };
    let shoved = false;
    arms.onTask = (event, tool) => {
      takedown.onTask(event);
      if (event === 'cut') {
        site.chain(false);
        setOpen('gate', 0);
        raid?.done('gate');
      }
      if (event === 'hit' || event === 'forced') shoved = true;
      if (event === 'forced') setOpen(forcing, 0);
      if (event === 'placed' && tool) {
        lay();
        tool.matrixWorld.decompose(charge.position, charge.quaternion, charge.scale);
        raid?.done('charge');
      }
      if (event === 'lit') {
        fuse.light();
        raid?.done('fuse');
      }
    };

    /** What the player can do from where they stand. */
    const within = (): { hint: string; start?(): void } | undefined => {
      if (raid?.outcome !== 'playing' || hands.busy) return undefined;
      const { x, z } = feet;
      const near = (at: NavPoint, reach: number) => Math.hypot(x - at.x, z - at.z) < reach;
      const force = (barrier: Barrier, target: Vector3, yaw: number) => () => {
        forcing = barrier;
        hands.start('shove', target, yaw);
      };
      if (opened.gate < 0 && near(GATE, 2.5)) {
        const outside = x > GATE.x;
        return { hint: 'E: cut the chain', start: () => hands.start('cut', new Vector3(GATE.x + (outside ? 0.03 : -0.03), ground.heightAt(GATE.x, GATE.z) + 1.34, GATE.z), outside ? WEST : EAST) };
      }
      const outdoors = !inRoom(x, z);
      if (opened.window < 0 && outdoors && near({ x: WINDOW.x, z: WINDOW.z - 1 }, 1.7)) return { hint: 'E: break in by the window (noisy)', start: force('window', new Vector3(WINDOW.x, FLOOR + 1.45, WINDOW.z - 0.2), SOUTH) };
      if (opened.door < 0 && near(DOOR, 2.3)) {
        return outdoors ? { hint: 'Locked. There must be another way in' } : { hint: 'E: force the door open', start: force('door', new Vector3(DOOR.x + 0.1, FLOOR + 1.45, DOOR.z), EAST) };
      }
      if (outdoors || !near({ x: CHARGE.x, z: CHARGE.z + 0.8 }, 1.4)) return undefined;
      if (raid.next === 'charge') return { hint: 'E: place the charge', start: () => hands.start('placeCharge', CHARGE) };
      if (raid.next === 'fuse') return { hint: 'E: light the fuse. You then have 30 seconds', start: () => hands.start('lightFuse', fuseEnd(CHARGE)) };
      return undefined;
    };
    let restart = () => {};
    const keys = new AbortController();
    window.addEventListener('keydown', (event) => {
      if (event.repeat || !player.locked) return;
      if (event.code === 'KeyE' && !(raid?.outcome === 'playing' && takedown.start())) within()?.start?.();
      if (event.code === 'Enter') restart();
    }, { signal: keys.signal });

    const goal = (game: Raid<Job>): string => {
      if (game.alarm.on) return 'ALARM: hide or get away';
      if (game.blasted) return 'Get away: back along the railway, down the valley';
      if (game.next === undefined) return `Get clear: ${Math.ceil(fuse.left)} s`;
      if (game.next === 'charge') return 'Place the charge on the row of cells';
      if (game.next === 'fuse') return 'Light the fuse';
      return {
        gorge: 'Climb down into the gorge and reach the river', river: 'Cross the river and climb to the railway. The easiest way up is to your left', railway: 'Follow the railway up to the plant, to your right',
        gate: 'Cut the chain on the railway gate', yard: 'Get into the basement on the gorge side: by the cable tunnel in the yard, or a window below', room: '',
      }[reached];
    };
    const walk = new WalkMode(ctx, player, () => {
      if (!raid) return '';
      const nearest = standing().sort((a, b) => b.sentry.awareness - a.sentry.awareness)[0];
      const filled = Math.round((nearest?.sentry.awareness ?? 0) * 10);
      return `${goal(raid)}\nNoticed ${'■'.repeat(filled)}${'□'.repeat(10 - filled)} · light on you ${Math.round(presence.light * 100)}% · ${player.stance} · ${Math.floor(raid.time / 60)}:${String(Math.floor(raid.time % 60)).padStart(2, '0')}`
        + `${health.wounds ? ` · WOUNDED ${health.wounds} of ${health.most}` : ''}\nE work · Q crouch · C prone · left fire · right aim · R reload · F lower · 1 2 weapon · 3 knife`;
    });
    const describe = (game: Raid<Job>): string => {
      const again = '\nPress Enter to go on from the last place you reached';
      if (game.outcome === 'won') {
        const { times } = game.alarm;
        return `The heavy water is gone, and so are you.\n${Math.floor(game.time / 60)} min ${Math.round(game.time % 60)} s, ${times === 0 ? 'and nobody saw you' : 'but they saw you'}`;
      }
      if (game.outcome === 'caught') return `Caught${again}`;
      if (game.outcome === 'shot') return `They shot you${again}`;
      if (game.outcome === 'fell') return `The fall killed you${again}`;
      if (game.outcome === 'blown up') return `Too close to the charge${again}`;
      return takedown.within ? 'E: kill the guard' : within()?.hint ?? '';
    };

    let left = false;
    player.onStep = (kind) => {
      const { position: { x, z }, velocity } = player.motor;
      const surface = roofed({ x, z }) ? 'concrete' : river.isBare(x, z) ? 'wet' : 'snow';
      steps.play(surface, kind, player.stance, Math.hypot(velocity.x, velocity.z), kind === 'land' ? landingVolume(player.motor.fallen) : 1);
      if (surface !== 'snow' || player.stance === 'prone' || !valley.takesPrints(x, z)) return;
      left = !left;
      const heading = camera.rotation.y;
      const side = left ? -0.1 : 0.1;
      boots.press(x + Math.cos(heading) * side, z - Math.sin(heading) * side, heading - side * 0.8, left ? 'left' : 'right');
    };

    const at = ({ x, z }: NavPoint, up = 1.6) => new Vector3(x, ground.heightAt(x, z) + up, z);
    const climb = line('Crossing and climb');
    const top = climb.at(-1)!;
    const track = (x: number) => railway.reduce((best, point) => (Math.abs(point.x - x) < Math.abs(best.x - x) ? point : best));
    const from: Record<Place, { stand: NavPoint; look: NavPoint }> = {
      gorge: { stand: START, look: climb[0]! }, river: { stand: line('Way down').at(-3)!, look: climb[3]! }, railway: { stand: top, look: track(740) },
      gate: { stand: track(196), look: GATE }, yard: { stand: { x: 166, z: -7 }, look: { x: 120, z: -4 } }, room: { stand: { x: TUNNEL.x, z: -51.5 }, look: CHARGE_AT },
    };
    /** Whether the player has got this far. */
    const arrived: Record<Exclude<Place, 'gorge'>, () => boolean> = {
      river: () => river.distanceTo(feet.x, feet.z) < 9, railway: () => feet.x > GATE.x && awayFrom(railway, feet.x, feet.z) < 4,
      gate: () => feet.x > GATE.x && Math.hypot(feet.x - GATE.x, feet.z - GATE.z) < 32, yard: () => opened.gate >= 0 && feet.x < GATE.x - 2 && feet.z > -40, room: () => inRoom(feet.x, feet.z),
    };
    const play = (place: Place, ...ready: Job[]) => {
      reset();
      raid = new Raid<Job>({ tasks: TASKS, escape: true });
      reached = place;
      for (const task of ready) raid.done(task);
      if (place === 'yard' || place === 'room') {
        raid.done(place === 'room' ? 'inside' : 'gate');
        site.chain(false);
        setOpen('gate', 10);
      }
      if (ready.includes('charge')) lay();
      if (ready.includes('fuse')) {
        lay();
        fuse.light();
      }
      const { stand, look } = from[place];
      walk.start(stand.x, stand.z, at(look));
      valley.arrive(camera);
      restart = () => play(reached);
    };
    const look = (eye: Vector3, target: Vector3) => {
      reset();
      walk.stop();
      camera.position.copy(eye);
      controls.target.copy(target);
      controls.update();
      valley.arrive(camera);
    };
    const views = {
      lit: () => play('room', 'charge', 'fuse'),
      gorge: () => look(new Vector3(150, 560, -330), new Vector3(20, 555, -40)),
      plant: () => look(new Vector3(190, 585, -90), new Vector3(40, 550, -30)),
      yard: () => look(new Vector3(130, 562, -16), new Vector3(40, 558, -22)),
      cells: () => look(new Vector3(33, FLOOR + 1.7, -52), new Vector3(CHARGE.x, FLOOR + 1, CHARGE.z)),
      way: () => look(at(START, 60), at(climb[4]!)),
    };
    for (const place of PLACES) gui.add({ go: () => play(place) }, 'go').name(NAMES[place]);
    for (const [name, label] of [['lit', 'Play: fuse is burning'], ['gorge', 'View: across the gorge'], ['plant', 'View: the plant'], ['yard', 'View: the yard'], ['cells', 'View: the cell room'], ['way', 'View: the way down and up']] as const) gui.add(views, name).name(label);
    const tune = gui.addFolder('Tuning').close();
    tune.add(night, 'intensity', 0, 2).name('night light');
    tune.add(player.motor.settings, 'walkSpeed', 2, 8);
    tune.add(player.motor.settings, 'uphillPenalty', 0, 1);
    tune.add(sounds, 'volume', 0, 2);
    gui.add({ credit: '©Kartverket, CC BY 4.0' }, 'credit').name('elevation data').disable();
    camera.far = 40000;
    camera.near = 0.3;
    controls.maxDistance = 3000;
    camera.updateProjectionMatrix();
    views.gorge();
    valley.planting.update(camera);
    await explosions.prepare(renderer, scene, camera);

    const middle = new Vector3();
    return {
      update(delta) {
        const playing = raid?.outcome === 'playing';
        walk.frozen = hands.busy || (raid !== undefined && !playing);
        if (inTunnel(feet.x, feet.z) && player.stance === 'standing') player.stance = 'crouching'; // too low to stand
        walk.update(delta);
        if (playing && falls.update()) {
          showWound();
          if (health.down) raid?.fell();
        }
        hands.update(delta);
        arms.shown = walk.active;
        if (walk.active) {
          if (!playing) wishes.trigger = false;
          arms.update(delta, camera, wishes, hands.busy ? undefined : player.stride);
          presence.update(delta, player.motor, player.stance);
          middle.copy(presence.body[Math.floor(presence.body.length / 2)]!);
          presence.light = lightLevel(middle, lamps, blocksLight);
          if (shotHeard) Object.assign(presence, { noise: SHOT_HEARD, danger: true });
          shotHeard = false;
          if (roofed(feet)) presence.noise *= THROUGH_WALLS;
          if (shoved) presence.noise = Math.max(presence.noise, SHOVE_HEARD); // the door itself makes it, so walls don't help
          shoved = false;
        }
        returnFire.active = playing;
        hurt.update(delta);
        const over = raid !== undefined && !playing;
        for (const guard of guards) guard.update(delta, walk.active ? presence : undefined, over && raid?.outcome !== 'won');
        takedown.update(delta);
        if (raid) {
          raid.update(delta, standing().map(({ sentry }) => ({
            state: sentry.state, sees: sentry.sees, distance: Math.hypot(feet.x - sentry.eye.x, feet.z - sentry.eye.z),
          })));
          if (playing && !raid.blasted) {
            for (const place of PLACES.slice(PLACES.indexOf(reached) + 1)) if (arrived[place as Exclude<Place, 'gorge'>]()) reached = place;
            if (reached === 'room') raid.done('inside');
          }
          if (feet.x > HALT.x && awayFrom(railway, feet.x, feet.z) < 40) raid.escaped();
          walk.message = describe(raid);
        }
        const alarm = raid?.alarm.on ?? false;
        if (alarm) for (const guard of guards) guard.takeUpArms();
        if (alarm !== site.floodlights.on) siren.on = site.floodlights.on = alarm; // both documented
        site.floodlights.update(delta);

        for (const barrier of ['gate', 'window', 'door'] as const) {
          if (opened[barrier] >= 0) opened[barrier] += delta;
          const share = opened[barrier] < 0 ? 0 : Math.round((1 - Math.exp(-opened[barrier] * (barrier === 'gate' ? 1.6 : 5))) * 500) / 500;
          if (share !== drawn[barrier]) site.open(barrier, share);
          drawn[barrier] = share;
        }
        if (fuse.update(delta)) blowUp();
        hiss.update(fuse, camera.position);
        for (const cell of site.cells) cell.update(delta);
        wind.update(delta);
        explosions.update(delta, wind.velocity);
        gunfire.update(delta, wind.velocity);
        sky.update(delta, wind.velocity);
        const covered = roofed(camera.position);
        flakes.visible = drift.visible = !covered;
        flakes.velocity.set(wind.velocity.x, -1.1, wind.velocity.z);
        flakes.update(delta, camera.position);
        drift.update(delta, camera.position, wind.velocity, Math.min(Math.max((wind.velocity.length() - 2) / 5, 0), 1) * (covered ? 0 : 0.8));
        boots.update(delta, snowfall / 200);
        howl.setVolume(0.12 * (0.45 + 0.9 * wind.gust) * (covered ? 0.3 : 1));
        water.update(camera.position);
        hum.volume = covered ? 0.3 : 0.2;
        hum.update(camera.position);
        valley.update(delta, camera, background);
        steadySun(moon, moonFrom, camera.position);
        feel.update(delta);
      },
      dispose() {
        stopListening();
        keys.abort();
        walk.dispose();
        for (const thing of [siren, howl, hum, water, hiss, sounds, fuse, explosions, blood, gunfire, hurt, boots, sky, drift, flakes.geometry, flakes.material, ...guards, soldiers, arms, valley, site, snowMap]) thing.dispose();
        disposePlants(models.values());
      },
    };
  },
});
