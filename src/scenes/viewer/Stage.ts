import {
  Color, DirectionalLight, GridHelper, Group, HemisphereLight, Mesh, MeshLambertMaterial, PlaneGeometry, SpotLight,
} from 'three';

// sky, ground, light from above, light from below, its strength, sun, lamp
const LIGHTS = {
  day: [0xaab4c0, 0xb9bcc0, 0xdfe9ff, 0x77716a, 1.6, 2.2, 0],
  lamp: [0x080c14, 0xc4cad4, 0x5f7fb5, 0x2c3a55, 0.5, 0, 75],
  night: [0x080c14, 0xc4cad4, 0x5f7fb5, 0x2c3a55, 0.9, 0, 0],
} as const;
export type LightName = keyof typeof LIGHTS;
export const LIGHT_NAMES = Object.keys(LIGHTS) as LightName[];

/** Ground and lights for looking at models, in the kinds of light the game has. */
export class Stage extends Group {
  /** The ground and its grid, which can be tilted. */
  private readonly floor = new Group();
  readonly grid = new GridHelper(4, 40, 0x222222, 0x555555); // 10 cm squares
  private readonly ground = new Mesh(new PlaneGeometry(40, 40).rotateX(-Math.PI / 2), new MeshLambertMaterial());
  private readonly ambient = new HemisphereLight();
  private readonly sun = new DirectionalLight(0xffffff, 0);
  private readonly lamp = new SpotLight(0xffd3a0, 0, 30, 0.9, 0.65, 2);

  /** `reach` is how far from the middle the sun casts shadows, in metres. */
  constructor(reach = 2) {
    super();
    this.ground.receiveShadow = true;
    this.grid.position.y = 0.001;
    this.grid.material.transparent = true;
    this.grid.material.opacity = 0.35;
    for (const light of [this.sun, this.lamp]) {
      light.castShadow = true;
      light.shadow.mapSize.set(2048, 2048);
      light.shadow.normalBias = 0.005;
    }
    Object.assign(this.sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 12 });
    this.sun.position.set(-3, 5, 4);
    this.lamp.position.set(1.3, 3.4, 1.6); // as high as the lamp in the night scene
    this.lamp.shadow.camera.near = 0.3;
    this.floor.add(this.ground, this.grid);
    this.add(this.floor, this.ambient, this.sun, this.lamp);
  }

  /** Radians the ground rises towards the camera, along +z. */
  set slope(angle: number) {
    this.floor.rotation.x = -angle;
  }

  heightAt(_x: number, z: number): number {
    return z * Math.tan(-this.floor.rotation.x);
  }

  /** Switches the light and returns the colour of the sky to go with it. */
  light(name: LightName): Color {
    const [sky, ground, above, below, level, sun, lamp] = LIGHTS[name];
    this.ground.material.color.set(ground);
    this.ambient.color.set(above);
    this.ambient.groundColor.set(below);
    this.ambient.intensity = level;
    this.sun.intensity = sun;
    this.lamp.intensity = lamp;
    return new Color(sky);
  }
}
