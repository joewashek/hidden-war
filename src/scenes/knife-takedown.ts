import { Vector3 } from 'three';
import { SoundPlayer } from '@lib/audio/SoundPlayer';
import { Blood } from '@lib/effects/Blood';
import { FirstPersonController } from '@lib/player/FirstPersonController';
import { boxObstacles } from '@lib/player/boxObstacles';
import { defineScene } from '@playground/defineScene';
import { WalkMode } from '@playground/WalkMode';
import { Arms } from '../game/arms/Arms';
import { HandsOn } from '../game/arms/HandsOn';
import { loadWeaponSounds } from '../game/arms/loadWeaponSounds';
import { Guard } from '../game/Guard';
import { Gunfire } from '../game/gunfire/Gunfire';
import { SoldierModel } from '../game/soldier/Soldier';
import type { SoldierLook } from '../game/soldier/SoldierLook';
import { Takedown } from '../game/Takedown';
import { LIGHT_NAMES, Stage, type LightName } from './viewer/Stage';
import { weaponControls } from './viewer/weaponControls';

// Killing a guard from behind with the knife. The men notice nothing here, and stand up again when asked.
const HELD = ['thompson', 'colt', 'knife'];
const MEN: { x: number; look: Partial<SoldierLook> }[] = [
  { x: 0, look: {} }, { x: -2, look: { height: 'taller', build: 'heavy' } }, { x: 2, look: { height: 'shorter', build: 'thin', helmet: false } },
];

export default defineScene({
  title: 'Knife takedown',
  async setup(ctx) {
    const { scene, camera, controls, renderer, gui } = ctx;
    const [arms, soldiers] = await Promise.all([Arms.load({ sleeves: ['sleeves-snowsuit'], gloves: ['gloves-wool'], held: HELD }), SoldierModel.load()]);
    arms.wear('sleeves', 'sleeves-snowsuit');
    arms.wear('gloves', 'gloves-wool');
    arms.hold('knife');
    const sounds = new SoundPlayer(camera);
    const playSound = await loadWeaponSounds(sounds, HELD, ['silence']);
    const settings = { view: 'player' as 'player' | 'outside', speed: 1, light: 'lamp' as LightName };
    arms.onSound = (cue) => playSound(cue, settings.speed);
    const stage = new Stage(4);
    stage.grid.visible = false;
    const men = MEN.map(({ x, look }) => new Guard(soldiers, { post: { x, z: 0, yaw: Math.PI }, look, ground: stage, blocksSight: () => false, findPath: (_, to) => [to] }));
    const gunfire = new Gunfire({ ground: stage });
    const blood = new Blood({ ground: stage, mist: gunfire.smoke });
    scene.add(stage, arms, gunfire, blood, ...men);
    arms.onShot = ({ muzzle, direction, weapon }) => gunfire.shoot(muzzle, direction, weapon.look);
    arms.onCase = (thrown) => gunfire.eject(thrown);

    const player = new FirstPersonController(camera, renderer.domElement, stage, { limit: 9, obstacles: boxObstacles(men.map(({ space }) => space)) });
    const eye = camera.clone(); // the player's, also while they are looked at from outside
    const hands = new HandsOn(arms, player, eye);
    const takedown = new Takedown({ arms, hands, camera: eye, feet: player.motor.position, guards: men, blood, blocksSight: () => false });
    arms.onTask = (event) => takedown.onTask(event);
    const { wishes, dispose: stopListening } = weaponControls(player, arms, HELD, (name) => arms.take(name));
    const keys = new AbortController();
    window.addEventListener('keydown', (event) => { if (event.code === 'KeyE' && !event.repeat && player.locked) takedown.start(); }, { signal: keys.signal });
    const walk = new WalkMode(ctx, player, () => `${takedown.within ? 'E: kill him\n' : ''}1 2 3 weapon · F lower · Q crouch`);

    const reset = () => {
      hands.cancel();
      takedown.reset();
      for (const man of men) man.reset();
    };
    const stand = (x: number) => {
      player.place(x, 1.2, new Vector3(x, 1.5, 0));
      eye.position.copy(camera.position);
      eye.quaternion.copy(camera.quaternion);
    };
    const look = () => {
      controls.enabled = settings.view === 'outside';
      controls.minDistance = 0.1;
      controls.maxPolarAngle = Math.PI;
      controls.target.set(0, 1.3, 0);
      camera.position.set(-1.6, 1.7, -1.3);
      controls.update();
    };
    /** Kills one without walking up to him, once the knife is up. */
    let wanted = false;
    const kill = (i: number) => {
      walk.stop();
      reset();
      stand(MEN[i]!.x);
      look();
      wanted = true;
    };
    gui.add({ run: () => { reset(); walk.start(0, 4, new Vector3(0, 1.5, 0)); } }, 'run').name('Walk up to them');
    gui.add({ run: () => kill(0) }, 'run').name('Kill the first');
    gui.add({ run: () => kill(1) }, 'run').name('Kill the tall, heavy one');
    gui.add({ run: () => kill(2) }, 'run').name('Kill the short, thin one');
    gui.add({ reset }, 'reset').name('Everyone up again');
    gui.add(settings, 'view', { "through the player's eyes": 'player', 'from outside (drag to turn)': 'outside' }).onChange(() => { walk.stop(); look(); });
    gui.add(settings, 'speed', 0.1, 1, 0.1).name('slow motion');
    gui.add(settings, 'light', LIGHT_NAMES).onChange((name: LightName) => (scene.background = stage.light(name)));
    scene.background = stage.light(settings.light);
    stand(0);
    look();

    return {
      update(delta) {
        const time = delta * settings.speed;
        if (walk.active) {
          camera.position.copy(eye.position);
          walk.frozen = hands.busy;
          walk.update(time);
          if (!hands.busy) {
            eye.position.copy(camera.position);
            eye.quaternion.copy(camera.quaternion);
          }
        } else if (wanted && arms.ready === 'knife') wanted = !takedown.start();
        hands.update(time);
        arms.update(time, eye, wishes, walk.active && !hands.busy ? player.stride : undefined);
        for (const man of men) man.update(time);
        takedown.update(time);
        gunfire.update(time);
        if (walk.active || settings.view === 'player') {
          camera.position.copy(eye.position);
          camera.quaternion.copy(eye.quaternion);
        }
      },
      dispose() {
        stopListening();
        keys.abort();
        walk.dispose();
        sounds.dispose();
        blood.dispose();
        gunfire.dispose();
        arms.dispose();
        for (const man of men) man.dispose();
        soldiers.dispose();
      },
    };
  },
});
