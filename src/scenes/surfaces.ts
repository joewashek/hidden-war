import { BufferGeometry, Mesh, PlaneGeometry, SphereGeometry, Vector3 } from 'three';
import { block } from '@lib/models/block';
import { Props } from '@lib/models/Props';
import { FirstPersonController } from '@lib/player/FirstPersonController';
import { boxObstacles } from '@lib/player/boxObstacles';
import { DECALS, Decals, type Decal } from '@lib/render/Decals';
import { rockySnow } from '@lib/terrain/rockySnow';
import { tileFbm } from '@lib/textures/proceduralTexture';
import { defineScene } from '@playground/defineScene';
import { WalkMode } from '@playground/WalkMode';
import { joined } from '../game/places/building';
import { createSign, SIGNS, type SignName } from '../game/places/signs';
import { Finishes, PICTURE_SIZE } from '../game/places/textures';
import { LIGHT_NAMES, Stage, type LightName } from './viewer/Stage';

// Every photo surface, stain, sign and prop in one place. Walk up to them to see the grain.
const NAMES = Object.keys(PICTURE_SIZE) as (keyof typeof PICTURE_SIZE)[];
const WALL_Z = -5;
const PROPS = ['crate', 'drum', 'yard-gate', 'fence-post', 'wall-lamp', 'bulb-lamp', 'pipes', 'track', 'desk', 'pump', 'switchboard'];

export default defineScene({
  title: 'Surfaces and props',
  neutral: true,
  async setup(ctx) {
    const { scene, camera, controls, renderer, gui } = ctx;
    const snow = { value: 0 };
    const finishes = await Finishes.load(snow);
    const { pictures } = finishes;
    const props = await Props.load(PROPS.map((name) => `assets/models/${name}.glb`), { detail: pictures.detail, snow });
    const stage = new Stage(13);
    stage.grid.visible = false;
    scene.add(stage);

    // Walls, 2 m wide each
    const start = -NAMES.length;
    NAMES.forEach((name, i) => {
      const x = start + i * 2;
      scene.add(joined([block([x + 0.03, x + 1.97], [0, 2.4], [WALL_Z - 0.25, WALL_Z])], finishes.of(name, name === 'ice' ? { shine: 0.8 } : {})));
    });

    // Snow over rock: once with each rock
    const mounds = (['rock', 'rock-lichen'] as const).map((name, i) => {
      const shape: BufferGeometry = new SphereGeometry(1, 96, 48);
      const at = shape.getAttribute('position');
      for (let k = 0; k < at.count; k++) {
        const [x, y, z] = [at.getX(k), at.getY(k), at.getZ(k)];
        const push = 0.72 + 0.62 * tileFbm((x + z * 0.6 + 2 + i) / 4, (y + z * 0.5 + 2) / 4, 9, 4, 81 + i);
        at.setXYZ(k, x * push * 2.3, y > 0.93 ? y * push * 1.55 : (Math.round(y * push * 5) / 5) * 0.55 + y * push, z * push * 1.5);
      }
      shape.computeVertexNormals();
      const mound = new Mesh(shape, rockySnow({ snow: pictures.snow, rock: pictures[name], snowSize: 2.6, rockSize: 2.4, bareFrom: 48, detail: pictures.detail }));
      mound.position.set(i ? 17.5 : -17.5, 0.15, -4);
      mound.castShadow = mound.receiveShadow = true;
      scene.add(mound);
      return mound;
    });
    const field = new Mesh(new PlaneGeometry(60, 60).rotateX(-Math.PI / 2), finishes.of('snow', { size: 2.6 / 60, bare: true, detailRepeat: 7 }));
    field.position.y = 0.002;
    field.receiveShadow = true;
    scene.add(field);

    // Stains on a plain wall, and the signs
    const out = new Vector3(0, 0, 1);
    const stains: Decal[] = DECALS.map((kind, i) => ({ kind, at: new Vector3(-11 + i * 1.6, 1.2, 6 - 0.001), normal: out.clone().negate(), width: 1.4, height: 1.6 }));
    const wall = joined([block([-12, 12], [0, 2.4], [6, 6.25])], finishes.of('concrete-boards'));
    scene.add(wall, new Decals(pictures.decals, stains));
    (Object.keys(SIGNS) as SignName[]).forEach((name, i) => {
      const sign = createSign(name);
      sign.rotation.y = Math.PI;
      sign.position.set(8.6 + i * 1.1, 1.5, 6);
      scene.add(sign);
    });

    // Props
    scene.add(
      props.many('crate', [{ x: -11, y: 0, z: -1 }, { x: -10.1, y: 0, z: -1.05, turn: 0.1 }, { x: -10.6, y: 0.54, z: -1, turn: 0.3 }]), props.many('drum', [{ x: -8.8, y: 0, z: -1 }, { x: -8.15, y: 0, z: -1.1, turn: 2 }]),
      props.many('desk', [{ x: -6.4, y: 0, z: -1 }]), props.many('chair', [{ x: -6.5, y: 0, z: -0.2, turn: Math.PI + 0.3 }]), props.many('pump', [{ x: -3.9, y: 0, z: -1 }]),
      props.many('switchboard', [{ x: -1.3, y: 0, z: -1.3 }]), props.many('valve', [{ x: 0.6, y: 0.9, z: -1 }]), props.many('wheel', [{ x: 0.6, y: 1.2, z: -1 }]),
      props.many('straight', [{ x: 0.76, y: 0.9, z: -1 }]), props.many('elbow', [{ x: 1.96, y: 0.9, z: -1 }]), props.many('tee', [{ x: 0.24, y: 0.9, z: -1 }]),
      props.many('fence-post', [{ x: 3, y: 0, z: -1 }]), props.many('track', [{ x: 7.6, y: 0, z: -0.9 }, { x: 10.6, y: 0, z: -0.9 }]), props.one('yard-gate', { x: 5.3, y: 0, z: -1.2 }),
      props.one('wall-lamp', { x: -1.0, y: 2.3, z: WALL_Z }), props.one('bulb-lamp', { x: -2.9, y: 2, z: -1 }),
    );

    const settings = { light: 'day' as LightName, snow: 0 };
    const relight = () => (scene.background = stage.light(settings.light));
    relight();
    const player = new FirstPersonController(camera, renderer.domElement, stage, {
      limit: 22, obstacles: boxObstacles([{ minX: -14, maxX: 14, minZ: WALL_Z - 0.25, maxZ: WALL_Z }, { minX: -12, maxX: 12, minZ: 6, maxZ: 6.25 }]),
    });
    const walk = new WalkMode(ctx, player, () => 'Surfaces and props');
    const look = (at: Vector3, target: Vector3) => {
      walk.stop();
      camera.position.copy(at);
      controls.target.copy(target);
      controls.update();
    };
    const views = {
      props: () => look(new Vector3(-4.2, 2.6, 5.4), new Vector3(-4.2, 0.6, -1.5)),
      more: () => look(new Vector3(5, 2.6, 5), new Vector3(5.2, 0.6, -1.5)),
      walls: () => look(new Vector3(-7, 1.7, 1.2), new Vector3(-7, 1.1, WALL_Z)),
      walls2: () => look(new Vector3(7, 1.7, 1.2), new Vector3(7, 1.1, WALL_Z)),
      rock: () => look(new Vector3(-15.6, 1.9, 1.2), new Vector3(-17.4, 0.8, -4)),
      rock2: () => look(new Vector3(15.6, 1.9, 1.2), new Vector3(17.4, 0.8, -4)),
      close: () => look(new Vector3(-7, 1.4, WALL_Z + 0.7), new Vector3(-7.3, 1.2, WALL_Z)),
      stains: () => look(new Vector3(-3, 1.7, -0.3), new Vector3(-3, 1.2, 6)),
      signs: () => look(new Vector3(9.4, 1.6, 3), new Vector3(9.4, 1.4, 6)),
      walk: () => walk.start(0, 2.5, new Vector3(0, 1.4, -4)),
    };
    const labels: Record<keyof typeof views, string> = {
      props: 'View: props', more: 'View: gate and track', walls: 'View: snow to brick', walls2: 'View: wood to ice', rock: 'View: snow on pale rock', rock2: 'View: snow on dark rock',
      close: 'View: grain close up', stains: 'View: stains', signs: 'View: signs', walk: 'Walk around',
    };
    controls.minDistance = 0.3;
    for (const name of Object.keys(views) as (keyof typeof views)[]) gui.add(views, name).name(labels[name]);
    gui.add(settings, 'light', LIGHT_NAMES).onChange(relight);
    gui.add(snow, 'value', 0, 1).name('snow on things');
    views.props();
    return {
      update: (delta) => walk.update(delta),
      dispose() {
        walk.dispose();
        for (const mound of mounds) (mound.material as { dispose(): void }).dispose();
        props.dispose();
        finishes.dispose();
      },
    };
  },
});
