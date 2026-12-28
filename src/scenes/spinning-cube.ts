import {
  BoxGeometry, DirectionalLight, HemisphereLight, Mesh, MeshStandardMaterial, PlaneGeometry,
} from 'three';
import { defineScene } from '@playground/defineScene';

export default defineScene({
  title: 'Spinning cube',
  neutral: true,
  setup({ scene, gui }) {
    const params = { speed: 1, color: 0xff8844 };

    const sun = new DirectionalLight(0xffffff, 3);
    sun.position.set(3, 6, 4);
    sun.castShadow = true;
    scene.add(new HemisphereLight(0xbfd4ff, 0x40382e, 1), sun);

    const floor = new Mesh(new PlaneGeometry(12, 12), new MeshStandardMaterial({ color: 0x4a505c }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;

    const cube = new Mesh(new BoxGeometry(), new MeshStandardMaterial({ color: params.color }));
    cube.position.y = 1.2;
    cube.castShadow = true;
    scene.add(floor, cube);

    gui.add(params, 'speed', 0, 5);
    // Edit a hex value: lil-gui would misread the linear channels of a three Color.
    gui.addColor(params, 'color').onChange((hex: number) => cube.material.color.set(hex));

    return {
      update(delta) {
        cube.rotation.x += delta * params.speed * 0.6;
        cube.rotation.y += delta * params.speed;
      },
    };
  },
});
