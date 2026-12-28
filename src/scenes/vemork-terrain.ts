import {
  Color, CylinderGeometry, DirectionalLight, Fog, Group, HemisphereLight, InstancedMesh, Matrix4, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, Vector3,
} from 'three';
import { FirstPersonController } from '@lib/player/FirstPersonController';
import { ChunkedTerrain } from '@lib/terrain/ChunkedTerrain';
import { loadHeightField } from '@lib/terrain/HeightField';
import { defineScene } from '@playground/defineScene';
import { WalkMode } from '@playground/WalkMode';
import { FallRisk } from './viewer/FallRisk';

// 1 unit = 1 m, +x is east, -z is north, y is metres above sea level.
// The plant's published coordinates are at x = 0, z = 0. See docs/missions/vemork.md.
const FLAT = new Color(0xc9ced6);
const STEEP = new Color(0x4b4d52);

export default defineScene({
  title: 'Vemork terrain (grey box)',
  async setup(ctx) {
    const { scene, camera, renderer, controls, gui } = ctx;
    const field = await loadHeightField('assets/terrain/vemork.json');

    const sky = new Color(0x9fb0c4);
    scene.background = sky;
    scene.fog = new Fog(sky, 1500, 5500);
    const sun = new DirectionalLight(0xffffff, 2.5);
    sun.position.set(-3, 4, 2);
    scene.add(sun, new HemisphereLight(0xdfe9ff, 0x55504a, 1.2));

    const material = new MeshStandardMaterial({ vertexColors: true, roughness: 1 });
    const terrain = new ChunkedTerrain(field, {
      material,
      colorAt: (_height, normal, target) => {
        // Pale where snow could lie, dark on anything steeper than roughly 45 degrees.
        const flatness = Math.min(Math.max((normal.y - 0.6) / 0.25, 0), 1);
        target.lerpColors(STEEP, FLAT, flatness);
      },
    });
    scene.add(terrain);

    const ground = (x: number, z: number, above = 0) => new Vector3(x, field.heightAt(x, z) + above, z);

    const markers = new Group();
    const plant = new Mesh(new CylinderGeometry(2, 2, 60), new MeshBasicMaterial({ color: 0xe03c31 }));
    plant.position.copy(ground(0, 0, 30));
    markers.add(plant);
    scene.add(markers);

    // Person-height posts about every 12 m, only to give a sense of scale and speed.
    const postHeight = 1.8;
    const spots: Vector3[] = [];
    for (let x = -300; x <= 600; x += 12) {
      for (let z = -700; z <= 60; z += 12) {
        // Uneven but repeatable offsets, so the posts don't line up in rows.
        const px = x + 5 * Math.sin(x * 12.9 + z * 78.2);
        const pz = z + 5 * Math.sin(x * 39.3 + z * 11.1);
        spots.push(ground(px, pz, postHeight / 2));
      }
    }
    const posts = new InstancedMesh(
      new CylinderGeometry(0.12, 0.12, postHeight, 6),
      new MeshStandardMaterial({ color: 0x6b4a2f }),
      spots.length,
    );
    spots.forEach((spot, i) => posts.setMatrixAt(i, new Matrix4().setPosition(spot)));
    scene.add(posts);

    camera.far = 8000;
    camera.near = 0.5;
    controls.maxDistance = 5000;

    const player = new FirstPersonController(camera, renderer.domElement, field, {
      limit: field.halfExtent - 5,
      // Scrambling allowed: at 45 the direct climb to the plant is a knife edge, at
      // 52 it works along a corridor about 10 m wide and the cliffs still block.
      settings: { maxSlope: 52 },
    });
    const walk = new WalkMode(ctx, player, () => {
      const { state, slope, position } = player.motor;
      const above = Math.round(position.y - field.heightAt(0, 0));
      return `${player.stance} · ${state} · slope ${slope.toFixed(0)}° · ${Math.abs(above)} m ${above < 0 ? 'below' : 'above'} the plant${risk.status}`;
    });
    const risk = new FallRisk(renderer.domElement, player, walk);
    const walkFrom = (x: number, z: number, lookAt: Vector3) => {
      walk.start(x, z, lookAt);
      risk.begin(() => walkFrom(x, z, lookAt));
      terrain.update(camera.position, Infinity);
    };

    const look = (from: Vector3, at: Vector3) => {
      walk.stop();
      camera.position.copy(from);
      controls.target.copy(at);
      controls.update();
      terrain.update(camera.position, Infinity);
    };
    const views = {
      overview: () => look(new Vector3(1300, 1500, -1500), ground(0, 0)),
      acrossGorge: () => look(ground(150, -450, 40), ground(0, 0)),
      // Start points are ours, picked for testing. The real crossing point is unknown.
      walkNorth: () => walkFrom(150, -620, ground(0, 0)),
      walkFloor: () => walkFrom(200, -248, ground(0, 0)),
      walkPlant: () => walkFrom(0, -60, ground(150, -500)),
    };
    gui.add(views, 'overview').name('View: overview');
    gui.add(views, 'acrossGorge').name('View: across the gorge');
    gui.add(views, 'walkNorth').name('Walk: north side');
    gui.add(views, 'walkFloor').name('Walk: gorge floor');
    gui.add(views, 'walkPlant').name('Walk: at the plant');
    const movement = gui.addFolder('Movement').close();
    movement.add(player.motor.settings, 'walkSpeed', 0.5, 10);
    movement.add(player.motor.settings, 'sprintSpeed', 1, 20);
    movement.add(player.motor.settings, 'crouchSpeed', 0.5, 5);
    movement.add(player.motor.settings, 'proneSpeed', 0.2, 3);
    movement.add(player.motor.settings, 'proneStrafeSpeed', 0.2, 3);
    movement.add(player.motor.settings, 'uphillPenalty', 0, 1);
    movement.add(player.motor.settings, 'maxSlope', 20, 80);
    movement.add(player, 'headBob', 0, 0.1);
    movement.add(player, 'sensitivity', 0.0005, 0.005);
    gui.add(material, 'wireframe');
    gui.add(markers, 'visible').name('red post = plant');
    gui.add(posts, 'visible').name('scale posts (1.8 m)');
    gui.add({ credit: '©Kartverket, CC BY 4.0' }, 'credit').name('elevation data').disable();
    views.overview();

    return {
      update(delta) {
        walk.update(delta);
        risk.update(delta);
        terrain.update(camera.position);
      },
      dispose() {
        walk.dispose();
        risk.dispose();
        terrain.dispose();
      },
    };
  },
});
