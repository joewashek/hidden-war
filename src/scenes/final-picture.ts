import { AdditiveBlending, FogExp2, HemisphereLight, Mesh, MeshBasicMaterial, SpotLight, Sprite, SpriteMaterial, Vector3 } from 'three';
import { block } from '@lib/models/block';
import { Props, type PropSpot } from '@lib/models/Props';
import { FirstPersonController } from '@lib/player/FirstPersonController';
import { boxObstacles } from '@lib/player/boxObstacles';
import { ShadowBudget } from '@lib/render/ShadowBudget';
import { defineScene } from '@playground/defineScene';
import { WalkMode } from '@playground/WalkMode';
import { facade } from '../game/places/building';
import { Finishes } from '../game/places/textures';
import { SoldierModel } from '../game/soldier/Soldier';
import { glow } from './vemork-style/textures';

// A long wall with many lamps, to test shadows, the colours and the speed. An invented place.
const LAMPS = 8;
const APART = 8;
const LENGTH = LAMPS * APART;
const LAMP_COLOR = 0xffd3a0;
const NIGHT = 0x080c14;

export default defineScene({
  title: 'Final picture',
  async setup(ctx) {
    const { scene, camera, controls, renderer, gui, picture } = ctx;
    scene.fog = new FogExp2(NIGHT, 0.022);
    scene.background = scene.fog.color;
    const snow = { value: 0.9 };
    const [finishes, soldiers] = await Promise.all([Finishes.load(snow), SoldierModel.load()]);
    const props = await Props.load(['crate', 'drum', 'wall-lamp'].map((name) => `assets/models/${name}.glb`), { detail: finishes.pictures.detail, snow });
    const wall = facade({
      length: LENGTH, height: 7.5, bay: 4, sills: [1.5, 4.6], window: { width: 2.5, height: 2.2 },
      materials: { wall: finishes.of('concrete-boards'), plinth: finishes.of('concrete-dirty'), frame: finishes.of('metal-painted', { tint: 0x8d9696 }), glass: finishes.of('ice', { tint: 0x3a4149, shine: 0.9, bare: true }) },
    });
    const ground = new Mesh(block([-20, LENGTH + 20], [-1, 0], [-1, 40]), finishes.of('snow', { bare: true, patches: 0.16, size: 4 }));
    ground.receiveShadow = true;

    const crates: PropSpot[] = [];
    const drums: PropSpot[] = [];
    for (let i = 0; i < LAMPS; i++) {
      const x = (i + 0.5) * APART;
      crates.push({ x: x - 2.2, y: 0, z: 1.7, turn: i }, { x: x - 2.1, y: 0.54, z: 1.7, turn: i + 0.3 });
      drums.push({ x: x + 1.9, y: 0, z: 2.6 + (i % 3) * 0.5, turn: i * 2 });
    }
    const puff = glow();
    const lit = new MeshBasicMaterial({ color: 0xffefd0, fog: false });
    const lights = Array.from({ length: LAMPS }, (_, i) => {
      const x = (i + 0.5) * APART;
      const light = new SpotLight(LAMP_COLOR, 60, 16, 1.1, 0.6, 2);
      light.position.set(x, 3.4, 1.15);
      light.target.position.set(x, 0, 2.6);
      light.shadow.mapSize.set(1024, 1024);
      light.shadow.camera.near = 0.3;
      light.shadow.normalBias = 0.012;
      const lamp = props.one('wall-lamp', { x, y: 3.7, z: 0.3 });
      lamp.traverse((part) => (part.castShadow = false));
      const bulb = lamp.getObjectByName('bulb') as Mesh;
      bulb.material = lit;
      bulb.position.y -= 0.07;
      const halo = new Sprite(new SpriteMaterial({ map: puff, color: LAMP_COLOR, blending: AdditiveBlending, depthWrite: false, fog: false, opacity: 0.35 }));
      halo.position.copy(light.position).setZ(1.3);
      halo.scale.setScalar(2.4);
      scene.add(light, light.target, lamp, halo);
      return light;
    });
    const settings = { shadows: LAMPS }; // with fewer, you see shadows appear as you walk up to things
    let budget = new ShadowBudget(lights, settings.shadows);
    const guards = [1, 3, 6].map((i) => {
      const guard = soldiers.create();
      guard.position.set((i + 0.5) * APART + 0.4, 0, 3);
      guard.rotation.y = 0.5;
      scene.add(guard);
      return guard;
    });
    scene.add(wall, ground, props.many('crate', crates), props.many('drum', drums), new HemisphereLight(0x5f7fb5, 0x2c3a55, 0.5));

    const player = new FirstPersonController(camera, renderer.domElement, { heightAt: () => 0 }, {
      limit: LENGTH + 10,
      obstacles: boxObstacles([{ minX: -20, maxX: LENGTH + 20, minZ: -9, maxZ: 0.35 }, ...[...crates, ...drums].map(({ x, z }) => ({ minX: x - 0.35, maxX: x + 0.35, minZ: z - 0.35, maxZ: z + 0.35 }))]),
    });
    const casting = () => lights.flatMap((light, i) => (light.castShadow ? [i + 1] : [])).join(', ');
    const walk = new WalkMode(ctx, player, () => `lamps with shadows: ${casting()}`);
    const look = (at: Vector3, target: Vector3) => {
      walk.stop();
      camera.position.copy(at);
      controls.target.copy(target);
      controls.update();
      budget.settle(at);
    };
    const views = {
      along: () => look(new Vector3(3, 1.75, 6.5), new Vector3(20, 1.4, 1.5)),
      lamp: () => look(new Vector3(9.4, 1.65, 6.6), new Vector3(12.2, 1.6, 1)),
      face: () => look(new Vector3(13.2, 1.7, 4.6), new Vector3(12.4, 1.5, 3)),
      dark: () => look(new Vector3(30, 1.7, 22), new Vector3(28, 2, 0)),
      walk: () => {
        walk.start(3, 6, new Vector3(20, 1.4, 4));
        budget.settle(camera.position);
      },
    };
    for (const [name, label] of [['along', 'View: along the wall'], ['lamp', 'View: a lamp'], ['face', 'View: a guard'], ['dark', 'View: from the dark'], ['walk', 'Walk along the lamps']] as const) gui.add(views, name).name(label);
    gui.add(picture, 'split', 0, 1).name('compare: untreated').listen();
    gui.add(settings, 'shadows', 0, LAMPS, 1).name('lamps with shadows').onChange(() => {
      for (const light of lights) light.shadow.intensity = 1;
      budget = new ShadowBudget(lights, settings.shadows);
      budget.settle(camera.position);
    });
    views.along();
    return {
      update(delta) {
        walk.update(delta);
        for (const guard of guards) guard.update(delta);
        budget.update(camera.position, delta);
      },
      dispose() {
        picture.split = 0;
        walk.dispose();
        for (const guard of guards) guard.dispose();
        soldiers.dispose();
        props.dispose();
        finishes.dispose();
      },
    };
  },
});
