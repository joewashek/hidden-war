import {
  BoxGeometry, CylinderGeometry, DoubleSide, Group, LatheGeometry, MathUtils, Mesh, MeshLambertMaterial,
  MeshPhongMaterial, SphereGeometry, Sprite, SpriteMaterial, Vector2, type BufferGeometry, type Material, type Texture,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { limb } from './geometry';
import * as textures from './textures';

// A generic German sentry: greatcoat, steel helmet, slung rifle. The exact uniform
// and unit at Vemork that night are not yet researched.

function part(parts: BufferGeometry[], material: Material): Mesh {
  // Boxes are indexed and lathes too, so they merge as long as attributes match.
  const mesh = new Mesh(mergeGeometries(parts), material);
  parts.forEach((geometry) => geometry.dispose());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

const lathe = (points: [number, number][], sides: number) =>
  new LatheGeometry(points.map(([radius, y]) => new Vector2(radius, y)), sides);
const block = (w: number, h: number, d: number, x: number, y: number, z: number) =>
  new BoxGeometry(w, h, d).translate(x, y, z);

const HIP = 0.92;
const KNEE = 0.5;

export class Guard extends Group {
  private readonly hips = new Group();
  private readonly legs: { leg: Group; shin: Mesh; side: number }[] = [];
  private readonly leftArm = new Group();
  private readonly coat: Mesh;
  private readonly coatRest: Float32Array;
  private readonly head = new Group();
  private readonly torso = new Group();
  private readonly breath: Sprite;
  private time = 0;
  private stride = 0;
  /** Called whenever a foot lands. */
  onStep?: () => void;
  private swing = 0;

  /** Stands on y = 0 facing +z. */
  constructor(puff: Texture) {
    super();
    const woolMap = textures.wool();
    woolMap.repeat.set(3, 2);
    const wool = new MeshLambertMaterial({ map: woolMap, side: DoubleSide });
    const collarWool = new MeshLambertMaterial({ map: woolMap, color: 0x8f9a90, side: DoubleSide });
    const leather = new MeshPhongMaterial({ color: 0x17130f, specular: 0x333333, shininess: 25 });
    const skin = new MeshLambertMaterial({ map: textures.face() });
    const steel = new MeshPhongMaterial({ color: 0x3b413c, specular: 0x222222, shininess: 18 });
    const metal = new MeshPhongMaterial({ color: 0x1b1d20, specular: 0x666666, shininess: 50 });
    const wood = new MeshLambertMaterial({ color: 0x4a2d18 });

    // Legs hang from the hips and bend at the knee, so he can walk.
    for (const side of [-1, 1]) {
      const thigh = part([limb([0, 0.02, 0], [0, KNEE - HIP, 0], 0.08, 0.062)], wool);
      const shin = part([
        new CylinderGeometry(0.068, 0.058, 0.42, 9).translate(0, 0.27 - KNEE, -0.01),
        block(0.1, 0.09, 0.27, side * 0.012, 0.055 - KNEE, 0.055),
        new SphereGeometry(0.056, 8, 6).scale(0.95, 0.85, 1.2).translate(side * 0.012, 0.06 - KNEE, 0.18),
      ], leather);
      shin.position.y = KNEE - HIP;
      const leg = new Group();
      leg.position.set(side * 0.115, HIP, 0);
      leg.add(thigh, shin);
      this.legs.push({ leg, shin, side });
      this.hips.add(leg);
    }

    const coat = lathe([
      [0.245, 0.36], [0.225, 0.6], [0.195, 0.85], [0.172, 1.02], [0.182, 1.15],
      [0.2, 1.3], [0.195, 1.4], [0.15, 1.47], [0.075, 1.51],
    ], 18).scale(1.05, 1, 0.72);
    // Folds in the skirt of the coat.
    const position = coat.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i);
      if (y > 0.95) continue;
      const fold = 1 + 0.07 * Math.sin(Math.atan2(position.getX(i), position.getZ(i)) * 6) * ((0.95 - y) / 0.6);
      position.setX(i, position.getX(i) * fold);
      position.setZ(i, position.getZ(i) * fold);
    }
    coat.computeVertexNormals();

    // Facing +z, the guard's right hand is on the -x side.
    const sleeves = [
      new SphereGeometry(0.078, 9, 7).translate(-0.19, 1.395, 0),
      limb([-0.2, 1.4, 0], [-0.3, 1.14, 0.03], 0.074, 0.06), limb([-0.3, 1.14, 0.03], [-0.205, 1.26, 0.19], 0.062, 0.05),
      new SphereGeometry(0.062, 8, 6).translate(-0.3, 1.14, 0.03),
    ];
    const leftSleeve = [
      new SphereGeometry(0.078, 9, 7).translate(-0.01, -0.005, 0),
      limb([0, 0, 0], [0.07, -0.28, -0.03], 0.074, 0.06), limb([0.07, -0.28, -0.03], [0.065, -0.54, 0.05], 0.061, 0.046),
      new SphereGeometry(0.061, 8, 6).translate(0.07, -0.28, -0.03),
    ];
    const leftGlove = new SphereGeometry(0.05, 8, 6).scale(0.75, 1.3, 0.9).translate(0.065, -0.565, 0.058);
    this.leftArm.position.set(0.2, 1.4, 0);
    this.leftArm.add(part(leftSleeve, wool), part([leftGlove], leather));
    const collar = lathe([[0.115, 1.45], [0.105, 1.5], [0.092, 1.565]], 12).scale(1, 1, 0.95);
    const gloves = [
      new SphereGeometry(0.05, 8, 6).scale(0.8, 1.15, 0.9).translate(-0.19, 1.285, 0.21),
    ];
    const belt = [
      new CylinderGeometry(0.187, 0.187, 0.05, 18, 1, true).scale(1.05, 1, 0.75).translate(0, 1.02, 0),
      block(0.13, 0.085, 0.045, -0.1, 1.0, 0.135), block(0.13, 0.085, 0.045, 0.1, 1.0, 0.135), // pouches
      limb([-0.17, 1.43, 0.06], [-0.2, 1.26, 0.2], 0.012, 0.012, 4), // sling
      limb([-0.17, 1.45, 0.04], [-0.2, 1.42, -0.17], 0.012, 0.012, 4),
    ];
    const buckle = block(0.05, 0.045, 0.012, 0, 1.02, 0.145);
    const buttons = [1.12, 1.22, 1.32].flatMap((y) => [-0.055, 0.055].map((x) =>
      new SphereGeometry(0.011, 5, 4).translate(x, y, 0.14 + (y - 1.12) * 0.03)));

    const stock = [
      limb([-0.25, 0.72, -0.19], [-0.235, 0.98, -0.19], 0.036, 0.024, 6),
      limb([-0.235, 0.98, -0.19], [-0.205, 1.6, -0.19], 0.024, 0.017, 6),
    ];
    const barrel = [
      limb([-0.207, 1.55, -0.19], [-0.194, 1.83, -0.19], 0.009, 0.008, 6),
      limb([-0.232, 1.06, -0.19], [-0.29, 1.05, -0.2], 0.007, 0.01, 5), // bolt
      block(0.035, 0.14, 0.04, -0.229, 1.1, -0.19),
    ];
    this.coat = part([coat], wool);
    this.coatRest = Float32Array.from(this.coat.geometry.getAttribute('position').array);
    this.torso.add(
      this.coat, this.leftArm, part(sleeves, wool), part([collar], collarWool), part([...gloves, ...belt], leather),
      part([buckle, ...buttons], metal), part(stock, wood), part(barrel, metal),
    );

    // Head and helmet turn around the neck.
    const skull = new SphereGeometry(0.1, 16, 12).scale(0.86, 1.2, 1);
    const helmet = lathe([
      [0.15, -0.055], [0.128, -0.012], [0.126, 0.02], [0.118, 0.06], [0.094, 0.1], [0.052, 0.127], [0.0001, 0.134],
    ], 18);
    const shell = helmet.getAttribute('position');
    for (let i = 0; i < shell.count; i++) {
      const y = shell.getY(i);
      const forward = shell.getZ(i) / 0.15;
      // The rim is a raised peak in front and a low flare over ears and neck.
      const front = MathUtils.smoothstep(forward, 0.1, 0.8);
      if (y < -0.03) shell.setY(i, y - 0.022 + 0.047 * front);
      shell.setZ(i, shell.getZ(i) * 1.12);
    }
    helmet.computeVertexNormals();
    steel.side = DoubleSide;
    this.head.add(
      part([
        skull,
        limb([0, 0.012, 0.092], [0, -0.026, 0.115], 0.009, 0.017, 6), // nose
        new CylinderGeometry(0.05, 0.055, 0.12, 9).translate(0, -0.12, -0.012),
      ], skin),
      part([helmet.translate(0, 0.045, -0.004)], steel),
      part([
        limb([-0.088, 0.0, 0.015], [-0.02, -0.122, 0.045], 0.006, 0.006, 4), // chin strap
        limb([0.088, 0.0, 0.015], [0.02, -0.122, 0.045], 0.006, 0.006, 4),
      ], leather),
    );
    this.head.position.set(0, 1.635, 0.012);
    this.torso.add(this.head);

    this.breath = new Sprite(new SpriteMaterial({ map: puff, color: 0x9a9080, transparent: true, depthWrite: false }));
    this.head.add(this.breath);
    this.hips.add(this.torso);
    this.add(this.hips);
  }

  /** Triangles in the model, to compare with the art direction. */
  get triangles(): number {
    let count = 0;
    this.traverse((object) => {
      if (object instanceof Mesh) count += (object.geometry as BufferGeometry).index!.count / 3;
    });
    return count;
  }

  /**
   * Walks at `speed` metres per second, or shifts his weight when standing.
   * `headYaw` is relative to the body.
   */
  update(delta: number, headYaw: number, speed: number): void {
    this.walk(delta, speed);
    this.time += delta;
    const t = this.time;
    this.torso.rotation.z = Math.sin(t * 0.45) * 0.012;
    this.torso.rotation.x = Math.sin(t * 0.8) * 0.006;
    this.torso.scale.y = 1 + Math.sin(t * 1.6) * 0.002;
    this.head.rotation.y = headYaw;
    this.head.rotation.x = 0.04 + Math.sin(t * 0.5) * 0.03;
    const phase = (t % 3.9) / 1.8;
    const visible = phase < 1;
    this.breath.visible = visible;
    if (visible) {
      this.breath.position.set(phase * 0.05, -0.06 + phase * 0.05, 0.14 + phase * 0.22);
      this.breath.scale.setScalar(0.08 + phase * 0.26);
      this.breath.material.opacity = 0.3 * Math.sin(Math.PI * Math.sqrt(phase));
    }
  }

  private walk(delta: number, speed: number): void {
    const wanted = speed < 0.05 ? 0 : Math.min(0.24 + speed * 0.11, 0.62);
    if (wanted === 0 && this.swing === 0) return;
    this.swing += (wanted - this.swing) * (1 - Math.exp(-8 * delta));
    if (wanted === 0 && this.swing < 0.004) this.swing = 0;
    // One full cycle covers four times the reach of a leg, so the feet don't slide.
    const landed = (stride: number) => Math.floor(stride / Math.PI - 0.5); // at full reach
    const before = landed(this.stride);
    if (this.swing > 0) this.stride += (speed * delta * 2 * Math.PI) / (4 * HIP * Math.sin(Math.max(this.swing, 0.2)));
    if (landed(this.stride) > before) this.onStep?.();
    const wave = Math.sin(this.stride);
    const lift = Math.cos(this.stride);
    const reach = this.swing * wave;
    for (const { leg, shin, side } of this.legs) {
      leg.rotation.x = -side * reach;
      // The knee bends while the leg swings forward.
      shin.rotation.x = Math.max(side * lift, 0) * this.swing * 2.2;
    }
    this.hips.position.y = -HIP * (1 - Math.cos(reach));
    this.leftArm.rotation.x = reach * 0.9;
    this.torso.rotation.y = reach * 0.12;

    // The skirt of the coat follows whichever leg is under it.
    const position = this.coat.geometry.getAttribute('position');
    const forward = Math.sin(reach) * 0.9;
    for (let i = 0; i < position.count; i++) {
      const y = this.coatRest[i * 3 + 1]!;
      if (y >= HIP) continue;
      const side = MathUtils.clamp(this.coatRest[i * 3]! / 0.13, -1, 1);
      position.setZ(i, this.coatRest[i * 3 + 2]! + side * forward * (HIP - y));
    }
    position.needsUpdate = true;
    this.coat.geometry.computeVertexNormals();
  }
}
