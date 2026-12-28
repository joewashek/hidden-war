import {
  Color, CylinderGeometry, DirectionalLight, HemisphereLight, Mesh, MeshLambertMaterial, PlaneGeometry, Vector3,
} from 'three';
import { Planting, type Spot } from '@lib/nature/Planting';
import { disposePlants, loadPlants } from '@lib/nature/plantModels';
import { defineScene } from '@playground/defineScene';

// Every plant and rock side by side, next to a post as tall as a man.
export const NATURE_FILES = ['spruce', 'pine', 'birch', 'bushes', 'deadwood', 'rocks', 'ice'].map((name) => `assets/models/${name}.glb`);
const LIGHTS = {
  day: [0xaab4c0, 0xdfe9ff, 0x9aa2ac, 1.7, 0xfff1dc, 2.3],
  moonlight: [0x0d131f, 0x6f8fc5, 0x3c4b68, 0.45, 0xa9c2f0, 0.55],
} as const;

export default defineScene({
  title: 'Trees, bushes and rocks',
  async setup({ scene, camera, renderer, controls, gui }) {
    const models = await loadPlants(NATURE_FILES);
    const snow = { value: 0.8 };
    const ground = new Mesh(new PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new MeshLambertMaterial());
    ground.receiveShadow = true;
    const ambient = new HemisphereLight();
    const sun = new DirectionalLight();
    sun.position.set(-18, 26, 24);
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    Object.assign(sun.shadow.camera, { left: -55, right: 55, top: 40, bottom: -40, near: 1, far: 130 });
    sun.shadow.normalBias = 0.04;
    scene.add(ground, ambient, sun);

    // Three rows: trees, the big rocks far behind them, and everything small in front
    const rows = [
      [...models.keys()].filter((name) => /^(spruce|pine|birch|snag)/.test(name)),
      [...models.keys()].filter((name) => /^(cliff|rock-[34]|ice-|log)/.test(name)),
      [...models.keys()].filter((name) => /^(juniper|scrub|heather|grass|stump|rock-[12]|icicles)/.test(name)),
    ];
    const spots: Spot[] = [];
    const posts = new CylinderGeometry(0.12, 0.12, 1.8, 8).translate(0, 0.9, 0);
    const red = new MeshLambertMaterial({ color: 0x9c3a30 });
    rows.forEach((row, r) => {
      const gap = [1.4, 1.2, 0.7][r]!;
      const total = row.reduce((sum, name) => sum + models.get(name)!.radius * 2 + gap, 0);
      let x = -total / 2;
      const z = [-9, -36, 7][r]!;
      const post = new Mesh(posts, red);
      post.position.set(x - 0.8, 0, z);
      post.castShadow = true;
      scene.add(post);
      for (const name of row) {
        const { radius } = models.get(name)!;
        x += radius + gap / 2;
        spots.push({ name, x, y: /^ice-/.test(name) ? 4.2 : /^icicles/.test(name) ? 1.4 : 0, z });
        x += radius + gap / 2;
      }
    });
    const planting = new Planting({ models, renderer, snow, pictureFrom: 90, seenFrom: 1000 }, spots);
    scene.add(planting);

    const settings = { light: 'day' as keyof typeof LIGHTS };
    const relight = () => {
      const [sky, above, below, level, color, strength] = LIGHTS[settings.light];
      scene.background = new Color(sky);
      ambient.color.set(above);
      ambient.groundColor.set(below);
      ambient.intensity = level;
      sun.color.set(color);
      sun.intensity = strength;
    };
    const resnow = () => {
      planting.retake();
      ground.material.color.set(0x5b5a48).lerp(new Color(0xccd2da), Math.min(snow.value * 1.6, 1));
    };
    relight();
    resnow();
    camera.far = 600;
    camera.updateProjectionMatrix();
    const look = (from: Vector3, at: Vector3) => {
      camera.position.copy(from);
      controls.target.copy(at);
      controls.update();
    };
    const views = {
      trees: () => look(new Vector3(0, 5, 24), new Vector3(0, 5.5, -9)),
      rocks: () => look(new Vector3(0, 2.6, -21), new Vector3(0, 2, -36)),
      small: () => look(new Vector3(0, 1.7, 13), new Vector3(0, 0.6, 7)),
      far: () => look(new Vector3(0, 8, 105), new Vector3(0, 5, -9)),
    };
    gui.add(views, 'trees').name('View: trees');
    gui.add(views, 'rocks').name('View: rocks and logs');
    gui.add(views, 'small').name('View: small things');
    gui.add(views, 'far').name('View: far off (flat pictures)');
    gui.add(snow, 'value', 0, 1, 0.05).name('snow').onChange(resnow);
    gui.add(settings, 'light', Object.keys(LIGHTS)).onChange(relight);
    views.trees();
    return {
      update: () => planting.update(camera),
      dispose() {
        planting.dispose();
        disposePlants(models.values());
      },
    };
  },
});
