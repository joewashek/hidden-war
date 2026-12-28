import { MathUtils, Vector3 } from 'three';
import type { SentryState } from '@lib/stealth/Sentry';
import { defineScene } from '@playground/defineScene';
import { Soldier, SoldierModel, type SoldierAction } from '../game/soldier/Soldier';
import { AVERAGE_LOOK, BUILDS, FACE_TRAITS, HEIGHTS, randomLook, seeded } from '../game/soldier/SoldierLook';
import { LIGHT_NAMES, Stage, type LightName } from './viewer/Stage';

// Tries out how different the guards can look. The man in front follows the sliders.
const ROW = 6;

export default defineScene({
  title: 'Soldier line-up',
  neutral: true,
  async setup({ scene, camera, controls, gui }) {
    const model = await SoldierModel.load();
    const stage = new Stage(4.5);
    stage.grid.visible = false;
    scene.add(stage);

    const yours = model.create();
    yours.position.z = 0.9;
    yours.ground = stage;
    scene.add(yours);
    let row: Soldier[] = [];
    const settings = { light: 'day' as LightName, squad: 1, slope: 0 };
    const action = { speed: 0, mood: 'calm' as SentryState, headYaw: 0, rifle: 'slung' as SoldierAction['rifle'] };
    const spin = { rate: 0 };
    const recruit = () => {
      row.forEach((soldier) => soldier.dispose());
      const random = seeded(settings.squad);
      row = Array.from({ length: ROW }, (_, i) => {
        const soldier = model.create(randomLook(random));
        soldier.position.set((i - (ROW - 1) / 2) * 0.95, 0, -0.9);
        soldier.ground = stage;
        return soldier;
      });
      scene.add(...row);
    };
    recruit();
    let travelled = 0;

    const look = (from: Vector3, at: Vector3) => {
      camera.position.copy(from);
      controls.target.copy(at);
      controls.update();
    };
    const views = {
      all: () => look(new Vector3(0, 1.7, 6.2), new Vector3(0, 0.95, 0)),
      yours: () => look(new Vector3(0.5, 1.55, 3.2), new Vector3(0, 0.95, 0.9)),
      face: () => look(new Vector3(0.25, 1.7, 1.75), new Vector3(0, 1.64, 0.95)),
      row: () => look(new Vector3(0.4, 1.7, 0.75), new Vector3(0, 1.55, -0.9)),
      random: () => {
        Object.assign(yours.look, randomLook(), { helmet: yours.look.helmet, gloves: yours.look.gloves, rifle: yours.look.rifle });
        refresh();
      },
      average: () => {
        Object.assign(yours.look, AVERAGE_LOOK);
        refresh();
      },
    };
    const refresh = () => {
      yours.applyLook();
      man.controllersRecursive().forEach((controller) => controller.updateDisplay());
    };
    gui.add(views, 'all').name('View: everyone');
    gui.add(views, 'yours').name('View: the man in front');
    gui.add(views, 'face').name('View: his face');
    gui.add(views, 'row').name('View: faces in the row');
    gui.add(settings, 'light', LIGHT_NAMES).onChange((name: LightName) => (scene.background = stage.light(name)));
    gui.add(settings, 'squad', 1, 50, 1).name('squad behind').onChange(recruit);
    const doing = gui.addFolder('What they do');
    doing.add(action, 'mood', ['calm', 'suspicious', 'alert', 'searching']);
    doing.add(action, 'speed', 0, 3.4).name('speed (m/s)');
    doing.add(action, 'headYaw', -1.2, 1.2).name('head turn');
    doing.add(spin, 'rate', -2, 2).name('turn on the spot');
    doing.add(settings, 'slope', -30, 30, 1).name('slope (degrees)')
      .onChange((degrees: number) => (stage.slope = MathUtils.degToRad(degrees)));
    doing.add(action, 'rifle', ['slung', 'ready', 'aim']);
    doing.add({ fire: () => [yours, ...row].forEach((soldier) => soldier.fire()) }, 'fire').name('Fire (while aiming)');
    const everyone = (act: (soldier: Soldier) => void) => () => [yours, ...row].forEach(act);
    const push = { back: new Vector3(0, 0, -1), front: new Vector3(0, 0, 1), side: new Vector3(1, 0, 0) };
    const combat = {
      reload: everyone((soldier) => soldier.reload()),
      hitFront: everyone((soldier) => soldier.hit(push.back)),
      hitSide: everyone((soldier) => soldier.hit(push.side)),
      back: everyone((soldier) => soldier.fall(push.back, 'back')),
      front: everyone((soldier) => soldier.fall(push.front, 'front')),
      side: everyone((soldier) => soldier.fall(push.side, 'side')),
      reset: everyone((soldier) => soldier.reset()),
    };
    doing.add(combat, 'reload').name('Reload (rifle in hand)');
    doing.add(combat, 'hitFront').name('Hit from the front');
    doing.add(combat, 'hitSide').name('Hit from his right');
    doing.add(combat, 'back').name('Fall on his back');
    doing.add(combat, 'front').name('Fall on his face');
    doing.add(combat, 'side').name('Fall on his side');
    doing.add(combat, 'reset').name('Stand up again');
    const man = gui.addFolder('The man in front');
    man.add(yours.look, 'height', Object.keys(HEIGHTS));
    man.add(yours.look, 'build', Object.keys(BUILDS));
    man.add(yours.look, 'skinTone', -1, 1).name('skin tone');
    for (const trait of FACE_TRAITS) man.add(yours.look, trait, -1, 1);
    man.add(yours.look, 'helmet');
    man.add(yours.look, 'gloves');
    man.add(yours.look, 'rifle');
    man.onChange(() => yours.applyLook());
    gui.add(views, 'random').name('Random man');
    gui.add(views, 'average').name('Average man');
    controls.minDistance = 0.4;
    controls.maxPolarAngle = Math.PI * 0.55;
    camera.near = 0.05;
    camera.updateProjectionMatrix();
    scene.background = stage.light('day');
    views.all();

    return {
      update(delta) {
        for (const soldier of [yours, ...row]) {
          soldier.rotation.y += spin.rate * delta;
          soldier.position.y = stage.heightAt(soldier.position.x, soldier.position.z);
          soldier.update(delta, action);
        }
        // They stay put and the ground moves, like on a treadmill.
        stage.grid.visible = action.speed > 0;
        stage.grid.position.z = -((travelled += action.speed * delta) % 0.1);
      },
      dispose() {
        yours.dispose();
        row.forEach((soldier) => soldier.dispose());
        model.dispose();
      },
    };
  },
});
