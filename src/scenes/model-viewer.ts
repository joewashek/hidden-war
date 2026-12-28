import {
  AnimationMixer, Box3, LoopOnce, LoopPingPong, Mesh, Vector3, type AnimationAction, type Group, type Material,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { disposeObject } from '@lib/disposeObject';
import { modelStats } from '@lib/models/modelStats';
import { defineScene } from '@playground/defineScene';
import { LIGHT_NAMES, Stage, type LightName } from './viewer/Stage';

// Shows the models made by `npm run models`, in the kinds of light the game has.
const FOLDER = 'assets/models';
const NONE = 'none';

export default defineScene({
  title: 'Model viewer',
  neutral: true,
  async setup({ scene, camera, controls, gui }) {
    const response = await fetch(`${FOLDER}/index.json`, { cache: 'no-cache' });
    if (!response.ok) throw new Error('No models yet. Run: npm run models');
    const names = (await response.json()) as string[];

    const stage = new Stage();
    scene.add(stage);

    const settings = {
      model: names[0] ?? NONE, light: 'day' as LightName, turn: 0.4, wireframe: false, grid: true,
      animation: NONE, loop: true, triangles: 0, draws: 0, textures: '',
    };
    const loader = new GLTFLoader();
    let model: Group | undefined;
    let mixer: AnimationMixer | undefined;
    let actions = new Map<string, AnimationAction>();
    let latest = 0;
    let disposed = false;

    const clear = () => {
      mixer?.stopAllAction();
      mixer = undefined;
      if (model) disposeObject(model);
      model = undefined;
    };

    const setWireframe = () => model?.traverse((object) => {
      if (object instanceof Mesh) (object.material as Material & { wireframe: boolean }).wireframe = settings.wireframe;
    });

    const play = () => {
      mixer?.stopAllAction();
      const action = actions.get(settings.animation);
      if (!action) return;
      action.setLoop(settings.loop ? LoopPingPong : LoopOnce, settings.loop ? Infinity : 1);
      action.clampWhenFinished = true;
      action.reset().play();
    };

    const frame = () => {
      if (!model) return;
      const box = new Box3().setFromObject(model);
      const size = box.getSize(new Vector3()).length();
      box.getCenter(controls.target);
      camera.near = size / 100;
      camera.updateProjectionMatrix();
      camera.position.copy(controls.target).add(new Vector3(0.55, 0.35, 1).setLength(size * 1.35));
      controls.minDistance = size * 0.3;
      controls.update();
    };

    const show = async (keepView = false) => {
      const id = ++latest;
      // The time in the address makes the browser fetch a rebuilt model.
      const gltf = await loader.loadAsync(`${FOLDER}/${settings.model}.glb?${Date.now()}`);
      if (disposed || id !== latest) return disposeObject(gltf.scene);
      const angle = model?.rotation.y ?? 0;
      clear();
      model = gltf.scene;
      model.traverse((object) => (object.castShadow = object.receiveShadow = true));
      // Things made to be held have their origin in the hand, so part of them would be under the floor.
      model.position.y -= Math.min(new Box3().setFromObject(model).min.y, 0);
      scene.add(model);
      const animated = new AnimationMixer(model);
      mixer = animated;
      actions = new Map(gltf.animations.map((clip) => [clip.name, animated.clipAction(clip)]));
      if (!actions.has(settings.animation)) settings.animation = NONE;
      animationPicker = animationPicker.options([NONE, ...actions.keys()]).onChange(play);
      const { triangles, draws, textures } = modelStats(model);
      Object.assign(settings, { triangles, draws, textures: textures.join(', ') || NONE });
      setWireframe();
      play();
      if (keepView) model.rotation.y = angle;
      else frame();
    };
    const report = (error: unknown) => console.error(`Could not show ${settings.model}`, error);

    gui.add(settings, 'model', names).onChange(() => show().catch(report));
    gui.add({ reload: () => show(true).catch(report) }, 'reload').name('Reload after a rebuild');
    gui.add(settings, 'light', LIGHT_NAMES).onChange((name: LightName) => (scene.background = stage.light(name)));
    gui.add(settings, 'turn', 0, 2).name('turntable');
    gui.add(settings, 'wireframe').onChange(setWireframe);
    gui.add(settings, 'grid').name('10 cm grid').onChange((on: boolean) => (stage.grid.visible = on));
    let animationPicker = gui.add(settings, 'animation', [NONE]);
    gui.add(settings, 'loop').onChange(play);
    for (const name of ['triangles', 'draws', 'textures'] as const) gui.add(settings, name).listen().disable();
    controls.maxPolarAngle = Math.PI; // the floor can't be seen from below, so it doesn't hide the model
    scene.background = stage.light('day');
    await show();

    return {
      update(delta) {
        if (model) model.rotation.y += delta * settings.turn;
        mixer?.update(delta);
      },
      dispose() {
        disposed = true;
        clear();
      },
    };
  },
});
