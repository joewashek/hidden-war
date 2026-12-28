import { Box3, CatmullRomCurve3, Color, DirectionalLight, Fog, HemisphereLight, Matrix4, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { AmbientLoop } from '@lib/audio/AmbientLoop';
import { LineSound } from '@lib/audio/LineSound';
import { Siren } from '@lib/audio/Siren';
import { SoundPlayer } from '@lib/audio/SoundPlayer';
import { Blood } from '@lib/effects/Blood';
import { BlowingSnow } from '@lib/effects/BlowingSnow';
import { BurningFuse } from '@lib/effects/BurningFuse';
import { CloudySky } from '@lib/effects/CloudySky';
import { kickSnow } from '@lib/effects/Plume';
import { BOOT, SnowPrints } from '@lib/effects/SnowPrints';
import { Snowfall } from '@lib/effects/Snowfall';
import { Wind } from '@lib/effects/Wind';
import { NavGrid } from '@lib/navigation/NavGrid';
import { plantObstacles } from '@lib/nature/plantObstacles';
import { Planting } from '@lib/nature/Planting';
import { disposePlants, loadPlants } from '@lib/nature/plantModels';
import { boxObstacles, type BoxObstacle } from '@lib/player/boxObstacles';
import { FirstPersonController } from '@lib/player/FirstPersonController';
import { RoundObstacles } from '@lib/player/roundObstacles';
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
import { Guard } from '../game/Guard';
import { Bullets } from '../game/gunfire/Bullets';
import { Gunfire } from '../game/gunfire/Gunfire';
import { HitSounds } from '../game/gunfire/HitSounds';
import { ReturnFire } from '../game/gunfire/ReturnFire';
import { BUSH_SPEED, plantRule } from '../game/nature/plantRules';
import { Falls, landingVolume } from '../game/player/Falls';
import { Health } from '../game/player/Health';
import { PlayerSteps } from '../game/player/steps';
import { Raid, type RaidTask } from '../game/Raid';
import { SoldierModel } from '../game/soldier/Soldier';
import { Takedown } from '../game/Takedown';
import { NATURE_FILES } from './nature';
import { CHARGE, createYard, DOOR, INSIDE, OPENINGS } from './proof/yard';
import { plantWood, START } from './proof/wood';
import { glow } from './vemork-style/textures';
import { weaponControls } from './viewer/weaponControls';

// Everything so far in one minute of play, to see whether it adds up to the game we want: through a snowy wood, past two
// guards, into a room, a charge, a fuse, and out. The place, the guards and the task are made up; the fuse of 30 seconds
// and the Thompson are as documented for Vemork. See docs/roadmap.md, step 11.
const NIGHT = 0x0f1624;
const GUNS = ['thompson', 'colt', 'knife'];
const FUSE_SECONDS = 30;
const FUSE_END = CHARGE.clone().add(new Vector3(0, 0.13, 0.17)); // held out for the match
const SHADOWS = 42; // metres around the viewer
const SHOT_HEARD = 90; // metres
const THROUGH_WALLS = 0.35; // share of the distance at which something in the room is heard outside
const SAFE = 7; // metres from the charge, and out of the room
const HINTS: Record<RaidTask, string> = { door: 'E: force the door', charge: 'E: place the charge', fuse: 'E: light the fuse' };
const GOALS: Record<RaidTask, string> = {
  door: 'Get to the wooden door in the lit wall without being seen', charge: 'Place the charge on the row of cells', fuse: 'Light the fuse',
};

export default defineScene({
  title: 'Proof scene',
  async setup(ctx) {
    const { scene, camera, renderer, controls, gui } = ctx;
    scene.background = new Color(NIGHT);
    scene.fog = new Fog(NIGHT, 12, 125);
    const puff = glow();
    const night = new HemisphereLight(0x6f8fc5, 0x3c4b68, 0.4);
    const [yard, models, soldiers, arms, chargeFile] = await Promise.all([
      createYard(puff, night), loadPlants(NATURE_FILES), SoldierModel.load(),
      Arms.load({ sleeves: ['sleeves-snowsuit'], gloves: ['gloves-wool'], held: GUNS, tools: ['charge', 'matches'] }),
      new GLTFLoader().loadAsync('assets/models/charge.glb'),
    ]);
    const { field } = yard;
    const spots = plantWood(field);
    const planting = new Planting({ models, renderer, snow: { value: 0.6 }, pictureFrom: 45 }, spots);
    const moon = new DirectionalLight(0xa9c2f0, 0.5);
    moon.castShadow = true;
    moon.shadow.mapSize.set(2048, 2048);
    Object.assign(moon.shadow.camera, { left: -SHADOWS, right: SHADOWS, top: SHADOWS, bottom: -SHADOWS, near: 1, far: 260 });
    moon.shadow.normalBias = 0.05;
    const moonFrom = new Vector3(-0.5, 0.66, 0.56).normalize().multiplyScalar(130);
    const sky = new CloudySky();
    sky.setColors({ horizon: new Color(NIGHT), dark: new Color(0x0a101c), light: new Color(0x222d42) });
    const wind = new Wind({ speed: 3, direction: new Vector3(0.9, 0, 0.3) });
    const flakes = new Snowfall({ count: 14000, box: new Vector3(26, 14, 26), size: 0.028, light: { position: new Vector3(0, 3.4, 1.3), color: new Color(0xffd3a0).multiplyScalar(0.8), range: 5 } });
    flakes.color.set(0x8b9cb8);
    flakes.amount = 0.4;
    const roof = new Box3(new Vector3(-12, 0, -11.3), new Vector3(12, 8, 0.2));
    const drift = new BlowingSnow({ ground: field });
    drift.color.set(0x8b9cb8);
    arms.wear('sleeves', 'sleeves-snowsuit');
    arms.wear('gloves', 'gloves-wool');
    scene.add(yard.root, planting, night, moon, moon.target, sky, flakes, drift, arms);

    // Guards. Neither round is documented.
    const plants = new RoundObstacles(plantObstacles(spots, models, field, plantRule, BUSH_SPEED));
    const trunks: BoxObstacle[] = plants.all.filter(({ x, z, slowsTo }) => slowsTo === undefined && Math.abs(x) < 34 && Math.abs(z) < 50)
      .map(({ x, z, radius, top }) => ({ minX: x - radius, maxX: x + radius, minZ: z - radius, maxZ: z + radius, maxY: top }));
    const solid = [...yard.obstacles, ...trunks];
    const nav = new NavGrid(solid, { halfExtent: 48 });
    const blocksSight = sightBlocker(solid, field);
    const shared = { ground: field, blocksSight, breath: puff, findPath: nav.findPath.bind(nav) };
    const guards = [
      new Guard(soldiers, {
        ...shared, post: { x: 0.6, z: 2.7, yaw: 0.1 },
        patrol: [{ x: 0.6, z: 2.7, yaw: 0.1, wait: 4 }, { x: 9.8, z: 3.4, yaw: 0.9, wait: 9 }, { x: 13.6, z: -2, yaw: 1.6, wait: 5 }, { x: 9.8, z: 3.4 }],
      }),
      new Guard(soldiers, {
        ...shared, post: { x: -8.2, z: 7.4, yaw: 0.2 }, look: { height: 'taller', build: 'heavy', nose: 0.7, jaw: 0.6, skinTone: 0.5 },
        patrol: [{ x: -8.2, z: 7.4, yaw: 0.2, wait: 7 }, { x: 2.2, z: 8.2, yaw: 0.1, wait: 4 }, { x: -13, z: 6, yaw: -1.2, wait: 6 }],
      }),
    ];
    scene.add(...guards);
    const standing = () => guards.filter((guard) => !guard.down);

    const presence = new PlayerPresence();
    const blocksLight = sightBlocker([...solid, ...guards.map(({ space }) => space)], field);
    const inRoom = () => INSIDE.containsPoint(camera.position);
    const underRoof = (x: number, z: number) => x > roof.min.x && x < roof.max.x && z > roof.min.z && z < roof.max.z;
    const onFloor = (x: number, z: number) => z < 0.1 && underRoof(x, z);
    const solidGround = { heightAt: (x: number, z: number) => (onFloor(x, z) ? 0.015 : field.heightAt(x, z)) };
    const surfaceAt = (x: number, z: number) => (onFloor(x, z) ? 'concrete' : 'snow');
    const walls = boxObstacles([...yard.obstacles, ...guards.map(({ space }) => space)]);
    const player = new FirstPersonController(camera, renderer.domElement, solidGround, {
      limit: 66, slowdown: plants.slowdown,
      obstacles: (position, radius) => {
        plants.resolve(position, radius);
        walls(position, radius);
      },
    });

    // The charge, its fuse and what it breaks
    const charge = chargeFile.scene;
    charge.traverse((part) => (part.castShadow = part.receiveShadow = true));
    const explosions = new Explosions(solidGround);
    const fuse = new BurningFuse({
      path: new CatmullRomCurve3([[0, 0.13, 0.17], [0.015, 0.095, 0.155], [0.09, 0.015, 0.12], [0.175, -0.05, 0.06], [0.2, -0.035, 0.025], [0.175, -0.005, 0.012]].map(([x, y, z]) => new Vector3(x, y, z).add(CHARGE))),
      seconds: FUSE_SECONDS, sparks: explosions.sparks, smoke: explosions.smoke,
    });
    const gunfire = new Gunfire({ ground: solidGround, isSoft: (x, z) => !underRoof(x, z) });
    const boots = new SnowPrints({ ground: field, shape: BOOT, most: 600 });
    const blood = new Blood({ ground: solidGround, mist: gunfire.smoke });
    scene.add(charge, explosions, fuse, gunfire, boots, blood);

    // Sounds
    const sounds = new SoundPlayer(camera);
    const [playGun, hits, steps, feel, hiss, hum, howl] = await Promise.all([
      loadWeaponSounds(sounds, [...GUNS, 'rifle'], ['shove', 'placeCharge', 'lightFuse', 'silence']), HitSounds.load(sounds), PlayerSteps.load(sounds), BlastFeel.load(camera, sounds, ['charge']), FuseSound.load(sounds),
      sounds.load('assets/sounds/sfx/sfx100v2_loop_machine_01.ogg').then((recording) => new LineSound(sounds, recording, {
        points: [{ x: 2.6, y: 0.5, z: -5.4, share: 1 }], spacing: 100, blend: 0.1, fullVolumeWithin: 1.5, silentBeyond: 22,
      })),
      sounds.load('assets/sounds/sfx/wind.ogg').then((recording) => new AmbientLoop(sounds, recording, { trimStart: 2, trimEnd: 2.5, blend: 4 })),
    ]);
    const guardSteps = { sounds, sets: steps.sets, surfaceAt, listener: camera.position, silentBeyond: 25, volume: 1 };
    const heard = guards.map(() => ({ ...guardSteps }));
    guards.forEach((guard, i) => guard.hear(heard[i]!));
    const siren = new Siren(sounds);
    let sirenOn = false;

    // Weapons
    const choose = (gun: string) => arms.take(gun);
    const { wishes, dispose: stopListening } = weaponControls(player, arms, GUNS, choose);
    arms.hold('thompson');
    arms.onSound = (cue) => playGun(cue, 1);
    arms.onKick = (up, left) => { if (walk.active) player.turn(up, left); };
    arms.onCase = (thrown) => gunfire.eject(thrown);
    const bullets = new Bullets({ gunfire, solid: yard.solid, men: guards, player: presence, trunks: plants.all, ground: solidGround, groundIs: surfaceAt, sounds: hits });
    let shotHeard = false;
    arms.onShot = (shot) => {
      shotHeard = true;
      bullets.fire(shot);
    };

    // The raid
    const hands = new HandsOn(arms, player, camera);
    const takedown = new Takedown({ arms, hands, camera, feet: player.motor.position, guards, blood, blocksSight });
    let raid: Raid | undefined;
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
    let openFor = -1; // seconds since the door gave way
    let shaken = -1;
    let restart = () => {};
    const reset = () => {
      raid = undefined;
      hands.cancel();
      openFor = shaken = -1;
      yard.door(0);
      yard.bulb(true);
      charge.visible = false;
      fuse.reset();
      fuse.destroy(); // not there yet
      for (const thing of [...yard.cells, yard.window]) thing.mend();
      for (const guard of guards) guard.reset();
      takedown.reset();
      health.reset();
      hurt.clear();
      explosions.wipe();
      gunfire.clearMarks();
    };
    const blowUp = () => {
      const blast = BLASTS.charge;
      const clear = !inRoom() && camera.position.distanceTo(CHARGE) > SAFE;
      for (const cell of yard.cells) if (cell.position.distanceTo(CHARGE) < blast.breaksWithin) cell.break(CHARGE, blast.force);
      yard.window.break(new Vector3(2, 1.6, -2), blast.force);
      explosions.explode(blast, CHARGE, OPENINGS);
      feel.explode('charge', CHARGE, !inRoom());
      charge.visible = false;
      fuse.destroy();
      yard.bulb(false);
      raid?.blast(clear);
      // They come to look at the door
      const noise: SentryTarget = { position: new Vector3(DOOR.x, 0, 1.5), body: [new Vector3(DOOR.x, -50, 1.5)], stance: 'standing', speed: 0, noise: SHOT_HEARD, light: 0 };
      for (const guard of standing()) {
        guard.sentry.update(0.001, noise, () => true);
        guard.takeUpArms();
      }
    };
    arms.onTask = (event, tool) => {
      takedown.onTask(event);
      if (event === 'hit') shaken = 0;
      if (event === 'forced') {
        openFor = 0;
        raid?.done('door');
      }
      if (event === 'placed' && tool) {
        tool.matrixWorld.decompose(charge.position, charge.quaternion, charge.scale);
        charge.visible = true;
        fuse.reset();
        raid?.done('charge');
      }
      if (event === 'lit') {
        fuse.light();
        raid?.done('fuse');
      }
    };
    /** The task the player can do from where they stand. */
    const within = (): RaidTask | undefined => {
      const task = raid?.outcome === 'playing' && !hands.busy ? raid.next : undefined;
      if (!task) return undefined;
      const { x, z } = player.motor.position;
      const target = task === 'door' ? { x: DOOR.x, z: 0.9 } : { x: CHARGE.x, z: CHARGE.z + 0.8 };
      return Math.hypot(x - target.x, z - target.z) < (task === 'door' ? 1.1 : 1.3) ? task : undefined;
    };
    const work = () => {
      if (raid?.outcome === 'playing' && takedown.start()) return;
      const task = within();
      if (task === 'door') hands.start('shove', DOOR);
      if (task === 'charge') hands.start('placeCharge', CHARGE);
      if (task === 'fuse') hands.start('lightFuse', FUSE_END);
    };
    const keys = new AbortController();
    window.addEventListener('keydown', (event) => {
      if (event.repeat || !player.locked) return;
      if (event.code === 'KeyE') work();
      if (event.code === 'Enter') restart();
    }, { signal: keys.signal });

    const walk = new WalkMode(ctx, player, () => {
      if (!raid) return '';
      const nearest = standing().sort((a, b) => b.sentry.awareness - a.sentry.awareness)[0];
      const filled = Math.round((nearest?.sentry.awareness ?? 0) * 10);
      const goal = raid.alarm.on ? 'ALARM' : raid.next ? GOALS[raid.next] : raid.blasted ? 'Listen' : `Get clear: ${Math.ceil(fuse.left)} s`;
      return `${goal}\nNoticed ${'■'.repeat(filled)}${'□'.repeat(10 - filled)} · light on you ${Math.round(presence.light * 100)}% · ${player.stance} · ${arms.holding === 'knife' ? 'knife' : `${arms.handling?.rounds ?? 0} rounds`}${health.wounds ? ` · WOUNDED ${health.wounds} of ${health.most}` : ''}\n`
        + 'E work · Q crouch · C prone · left fire · right aim · R reload · F lower · 1 2 weapon · 3 knife';
    });
    const describe = (game: Raid): string => {
      const again = '\nPress Enter to go again';
      if (game.outcome === 'won') {
        const { times } = game.alarm;
        return `The cells are wrecked, and you are clear.\n${Math.round(game.time)} seconds, ${times === 0 ? 'and nobody saw you' : 'but they saw you'}${again}`;
      }
      if (game.outcome === 'caught') return `Caught${again}`;
      if (game.outcome === 'shot') return `They shot you${again}`;
      if (game.outcome === 'fell') return `The fall killed you${again}`;
      if (game.outcome === 'blown up') return `Too close to the charge${again}`;
      if (takedown.within) return 'E: kill the guard';
      const task = within();
      return task ? HINTS[task] : '';
    };

    let left = false;
    player.onStep = (kind) => {
      const { position, velocity } = player.motor;
      const speed = Math.hypot(velocity.x, velocity.z);
      steps.play(surfaceAt(position.x, position.z), kind, player.stance, speed, kind === 'land' ? landingVolume(player.motor.fallen) : 1);
      if (underRoof(position.x, position.z) || player.stance === 'prone') return;
      left = !left;
      const heading = camera.rotation.y;
      const side = left ? -0.1 : 0.1;
      boots.press(position.x + Math.cos(heading) * side, position.z - Math.sin(heading) * side, heading - side * 0.8, left ? 'left' : 'right');
      const forward = new Vector3(velocity.x, 0, velocity.z).normalize();
      kickSnow(gunfire.smoke, new Vector3(position.x, position.y + 0.04, position.z).addScaledVector(forward, 0.25), forward, Math.min(speed / 6, 1) * 0.6);
    };

    /** `later` lets the guards get on with their rounds first, in seconds. */
    const play = (x: number, z: number, target: Vector3, later: number, ...ready: RaidTask[]) => {
      reset();
      for (let time = 0; time < later; time += 0.1) for (const guard of guards) guard.sentry.update(0.1, undefined, blocksSight);
      raid = new Raid();
      for (const task of ready) raid.done(task);
      if (ready.includes('door')) openFor = 10;
      if (ready.includes('charge')) {
        charge.position.copy(CHARGE).add(new Vector3(0, 0, 0.005));
        charge.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(new Vector3(0, 1, 0), new Vector3(0, 0, 1), new Vector3(1, 0, 0)));
        charge.visible = true;
        fuse.reset();
      }
      if (ready.includes('fuse')) fuse.light();
      walk.start(x, z, target);
      restart = () => play(x, z, target, later, ...ready);
    };
    const look = (from: Vector3, target: Vector3, open = 0) => {
      reset();
      walk.stop();
      if (open) openFor = 10;
      camera.position.copy(from);
      controls.target.copy(target);
      controls.update();
    };
    const above = (x: number, z: number, up: number) => new Vector3(x, field.heightAt(x, z) + up, z);
    const views = {
      play: () => play(START.x, START.z, new Vector3(-1, 2, 0), 0),
      edge: () => play(-9, 17, new Vector3(-2, 1.6, 0), 10),
      door: () => play(-2.2, 2, new Vector3(-2, 1.5, 0), 22),
      room: () => play(-2, -1.2, new Vector3(CHARGE.x, 1.1, -6), 22, 'door'),
      lit: () => play(CHARGE.x, -5, new Vector3(CHARGE.x, 0.6, -6.3), 14, 'door', 'charge', 'fuse'),
      blast: () => {
        play(-0.5, 15, new Vector3(-0.6, 1.8, 0), 14, 'door', 'charge', 'fuse');
        fuse.update(FUSE_SECONDS - 6);
      },
      wood: () => look(above(START.x, START.z, 1.7), new Vector3(-1, 2, 0)),
      yard: () => look(new Vector3(-9, 2.2, 17), new Vector3(-1, 1.6, 0), 1),
      front: () => look(new Vector3(-4.6, 1.7, 5), new Vector3(-0.6, 1.5, 0)),
      cells: () => look(new Vector3(-4, 1.65, -1.4), new Vector3(0.4, 1.1, -6), 1),
    };
    for (const [name, label] of [['play', 'PLAY: the whole raid'], ['edge', 'Play: from the edge of the wood'], ['door', 'Play: from the door'], ['room', 'Play: from inside'], ['lit', 'Play: fuse is burning'], ['blast', 'Play: outside, just before the blast']] as const) gui.add(views, name).name(label);
    for (const [name, label] of [['wood', 'View: the wood'], ['yard', 'View: the yard'], ['front', 'View: the front'], ['cells', 'View: the room']] as const) gui.add(views, name).name(label);
    const settings = { snowfall: 0.4, wind: 3 };
    const tune = gui.addFolder('Tuning').close();
    tune.add(settings, 'snowfall', 0, 1, 0.05);
    tune.add(settings, 'wind', 0, 10, 0.5);
    tune.add(night, 'intensity', 0, 1.5).name('night light');
    tune.add(moon, 'intensity', 0, 2).name('moonlight');
    tune.add(guardSteps, 'volume', 0, 3, 0.05).name("guards' steps").onChange((volume: number) => heard.forEach((one) => (one.volume = volume)));
    tune.add(sounds, 'volume', 0, 2);
    camera.far = 400;
    controls.maxPolarAngle = Math.PI * 0.6;
    controls.minDistance = 0.3;
    camera.updateProjectionMatrix();
    views.wood();
    planting.update(camera);
    await explosions.prepare(renderer, scene, camera);

    const middle = new Vector3();
    let doorWas = -1;
    return {
      update(delta) {
        const playing = raid?.outcome === 'playing';
        walk.frozen = hands.busy || (raid !== undefined && !playing);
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
          presence.light = lightLevel(middle, yard.lights, blocksLight);
          if (hands.busy && arms.lunge > 0.1) presence.noise = Math.max(presence.noise, 6);
          if (shotHeard) Object.assign(presence, { noise: SHOT_HEARD, danger: true });
          shotHeard = false;
          if (inRoom()) presence.noise *= THROUGH_WALLS;
        }
        const over = raid !== undefined && !playing;
        returnFire.active = playing;
        hurt.update(delta);
        for (const guard of guards) guard.update(delta, walk.active ? presence : undefined, over && raid?.outcome !== 'won');
        takedown.update(delta);
        if (raid) {
          raid.update(delta, standing().map(({ sentry }) => ({
            state: sentry.state, sees: sentry.sees, distance: Math.hypot(presence.position.x - sentry.eye.x, presence.position.z - sentry.eye.z),
          })));
          walk.message = describe(raid);
        }
        const alarm = raid?.alarm.on ?? false;
        if (alarm) for (const guard of guards) guard.takeUpArms();
        if (alarm !== sirenOn) siren.on = sirenOn = alarm;

        // The door shakes at the first blow and bursts open at the second
        if (openFor >= 0) openFor += delta;
        if (shaken >= 0) shaken += delta;
        const shake = shaken < 0 ? 0 : 0.02 * Math.exp(-shaken * 9) * Math.cos(shaken * 40);
        const open = openFor < 0 ? 0 : 1 - Math.exp(-openFor * 5) - 0.07 * Math.sin(Math.min(openFor * 5, Math.PI)) ** 2;
        const door = Math.round((Math.abs(shake) + open) * 500) / 500;
        if (door !== doorWas) yard.door(door);
        doorWas = door;

        if (fuse.update(delta)) blowUp();
        hiss.update(fuse, camera.position);
        for (const thing of [...yard.cells, yard.window]) thing.update(delta);
        wind.speed = settings.wind;
        wind.update(delta);
        explosions.update(delta, wind.velocity);
        gunfire.update(delta, wind.velocity);
        sky.update(delta, wind.velocity);
        const roofed = underRoof(camera.position.x, camera.position.z);
        flakes.amount = settings.snowfall;
        flakes.visible = drift.visible = !roofed;
        flakes.velocity.set(wind.velocity.x, -1.2, wind.velocity.z);
        flakes.update(delta, camera.position);
        drift.update(delta, camera.position, wind.velocity, Math.min(Math.max((wind.velocity.length() - 2) / 5, 0), 1) * 0.7);
        boots.update(delta, settings.snowfall / 200);
        howl.setVolume(0.16 * Math.sqrt(settings.wind / 4) * (0.45 + 0.9 * wind.gust) * (roofed ? 0.35 : 1));
        hum.volume = raid?.blasted ? 0 : roofed ? 0.3 : 0.16;
        hum.update(camera.position);
        yard.terrain.update(camera.position);
        planting.update(camera);
        steadySun(moon, moonFrom, camera.position);
        feel.update(delta);
      },
      dispose() {
        stopListening();
        keys.abort();
        walk.dispose();
        siren.dispose();
        howl.dispose();
        hum.dispose();
        hiss.dispose();
        sounds.dispose();
        fuse.dispose();
        explosions.dispose();
        blood.dispose();
        gunfire.dispose();
        hurt.dispose();
        boots.dispose();
        sky.dispose();
        drift.dispose();
        flakes.geometry.dispose();
        flakes.material.dispose();
        for (const guard of guards) guard.dispose();
        soldiers.dispose();
        arms.dispose();
        planting.dispose();
        disposePlants(models.values());
        yard.dispose();
      },
    };
  },
});
