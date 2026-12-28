import {
  DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry, Quaternion, Vector3,
  OrthographicCamera, type MeshLambertMaterial, type PerspectiveCamera, type WebGLRenderer, type WebGLRenderTarget,
} from 'three';
import { plantMaterial } from './plantMaterial';
import { ViewCone } from './viewCone';
import { photographPlant, type PlantModel } from './plantModels';

export interface Spot {
  /** Which plant, by name. */
  name: string;
  x: number;
  y: number;
  z: number;
  /** Radians around the vertical. */
  turn?: number;
  size?: number;
  /** Stands square to this instead of upright, for things that lie on a slope. */
  up?: Vector3;
}

export interface PlantingOptions {
  models: ReadonlyMap<string, PlantModel>;
  renderer: WebGLRenderer;
  /** 0 to 1. Call `retake` after changing it. */
  snow: { value: number };
  /** Where trees give way to flat pictures, in metres. */
  pictureFrom?: number;
  /** How far a thing without a picture can be seen, in metres per metre of its height. */
  seenFrom?: number;
  /** Things out of view cast shadows up to this many metres away, for their longest shadows to reach into view. */
  shadowsFrom?: number;
  /** Whether they cast shadows from lamps as well as from the sun or moon. That draws them all again for each lamp. */
  lampShadows?: boolean;
}

interface Kind {
  plant: PlantModel;
  count: number;
  places: Float32Array; // x, y, z of each
  matrices: Float32Array;
  flat: Float32Array; // matrices for the pictures: no turn
  /** Last distance at which any of it is still drawn in full shape. */
  until: number;
  near: InstancedMesh[];
  /** How many of the near ones cast shadows. Those in view come first, then those that only do that. */
  casting: number;
  far?: InstancedMesh;
  picture?: WebGLRenderTarget;
}

const BAND = 12; // metres over which one gives way to the other
const STEP = 3; // metres the viewer moves before it sorts them again
const TURN = 0.12; // radians they turn before it does
const BIGGEST = 1.6; // times the size of the model
const UP = new Vector3(0, 1, 0);

/**
 * Many plants and rocks, drawn together: full shapes near the viewer, and flat pictures of the trees further off.
 * Small things without a picture disappear with distance. Doesn't dispose of the models.
 */
export class Planting extends Group {
  private readonly kinds: Kind[] = [];
  private readonly last = new Vector3(Infinity, 0, 0);
  private readonly lastWay = new Vector3();
  private readonly eye = new Vector3();
  private readonly way = new Vector3();
  private readonly cone = new ViewCone();
  private readonly unseen: number[] = [];
  private readonly seen: { i: number; away: number }[] = [];
  private readonly options: PlantingOptions;

  constructor(options: PlantingOptions, spots: readonly Spot[]) {
    super();
    this.options = options;
    const groups = new Map<string, Spot[]>();
    for (const spot of spots) {
      const group = groups.get(spot.name);
      if (group) group.push(spot);
      else groups.set(spot.name, [spot]);
    }
    for (const [name, group] of groups) {
      const plant = options.models.get(name);
      if (!plant) throw new Error(`No plant called ${name}`);
      this.kinds.push(this.build(plant, group));
    }
    this.retake();
  }

  /** How many are drawn in full shape and as pictures. */
  get drawn(): { near: number; far: number } {
    return this.kinds.reduce((sum, { near, far }) => ({ near: sum.near + near[0]!.count, far: sum.far + (far?.count ?? 0) }), { near: 0, far: 0 });
  }

  /** Takes the pictures again, after the snow has changed. */
  retake(): void {
    for (const kind of this.kinds) {
      if (kind.picture) photographPlant(this.options.renderer, kind.plant, this.options.snow, kind.picture);
    }
  }

  /** Call every frame. Only what is in view is drawn; what is behind the viewer still casts its shadow. */
  update(camera: PerspectiveCamera): void {
    const { eye, way, cone, unseen, seen } = this;
    camera.getWorldPosition(eye);
    camera.getWorldDirection(way);
    if (this.last.distanceTo(eye) < STEP && this.lastWay.dot(way) > Math.cos(TURN)) return;
    this.last.copy(eye);
    this.lastWay.copy(way);
    cone.set(camera, TURN + 0.06);
    for (const kind of this.kinds) {
      const { plant, places, matrices, flat, count, until, near, far } = kind;
      const reach = Math.hypot(plant.height / 2, plant.radius) * BIGGEST + STEP;
      const nearArray = near[0]!.instanceMatrix.array as Float32Array;
      const farArray = far?.instanceMatrix.array as Float32Array | undefined;
      const inside = (until + STEP) ** 2;
      const casts = ((this.options.shadowsFrom ?? 35) + STEP) ** 2;
      const outside = Math.max(until - BAND - STEP, 0) ** 2;
      let shapes = 0;
      let pictures = 0;
      for (let i = 0; i < count; i++) {
        const away = (places[i * 3]! - eye.x) ** 2 + (places[i * 3 + 1]! - eye.y) ** 2 + (places[i * 3 + 2]! - eye.z) ** 2;
        if (away >= inside && !farArray) continue;
        const inView = cone.touches(places[i * 3]!, places[i * 3 + 1]! + plant.height / 2, places[i * 3 + 2]!, reach);
        if (away < inside) {
          if (inView) seen.push({ i, away });
          else if (away < casts) unseen.push(i);
        }
        if (farArray && inView && away > outside) copyMatrix(flat, i, farArray, pictures++);
      }
      // Nearest first, so that the card can skip what is hidden behind them
      seen.sort((a, b) => a.away - b.away);
      for (const { i } of seen) copyMatrix(matrices, i, nearArray, shapes++);
      seen.length = 0;
      kind.casting = shapes + unseen.length;
      unseen.forEach((i, k) => copyMatrix(matrices, i, nearArray, shapes + k));
      unseen.length = 0;
      for (const mesh of near) show(mesh, shapes, kind.casting);
      if (far) show(far, pictures);
    }
  }

  dispose(): void {
    for (const { near, far, picture } of this.kinds) {
      for (const mesh of [...near, ...(far ? [far] : [])]) {
        (mesh.material as MeshLambertMaterial).dispose();
        mesh.dispose();
      }
      far?.geometry.dispose();
      picture?.dispose();
    }
    this.removeFromParent();
  }

  private build(plant: PlantModel, spots: readonly Spot[]): Kind {
    const { snow, renderer, pictureFrom = 60, seenFrom = 60 } = this.options;
    const count = spots.length;
    const pictured = plant.height > 2.5 && plant.parts.some((part) => part.cutOut);
    const until = pictured ? pictureFrom + BAND : Math.max(plant.height * seenFrom, 25);
    const fade = { from: until - BAND, to: until };
    const kind: Kind = {
      plant, count, until, places: new Float32Array(count * 3), matrices: new Float32Array(count * 16), flat: new Float32Array(count * 16), near: [], casting: 0,
    };
    const matrix = new Matrix4();
    const turn = new Quaternion();
    const tilt = new Quaternion();
    const place = new Vector3();
    const scale = new Vector3();
    spots.forEach((spot, i) => {
      place.set(spot.x, spot.y, spot.z).toArray(kind.places, i * 3);
      scale.setScalar(spot.size ?? 1);
      turn.setFromAxisAngle(UP, spot.turn ?? 0);
      if (spot.up) turn.premultiply(tilt.setFromUnitVectors(UP, spot.up));
      matrix.compose(place, turn, scale).toArray(kind.matrices, i * 16);
      matrix.compose(place, turn.identity(), scale).toArray(kind.flat, i * 16);
    });
    const shared = new InstancedBufferAttribute(new Float32Array(count * 16), 16).setUsage(DynamicDrawUsage);
    kind.near = plant.parts.map(({ geometry, map, cutOut }) => {
      const mesh = new InstancedMesh(geometry, plantMaterial(map, { snow, cutOut, fade: { ...fade, comes: false } }), 0);
      mesh.instanceMatrix = shared;
      mesh.castShadow = mesh.receiveShadow = true;
      let inView = 0;
      mesh.onBeforeShadow = (_renderer, _object, _camera, light) => {
        inView = mesh.count;
        mesh.count = this.options.lampShadows || light instanceof OrthographicCamera ? kind.casting : 0;
      };
      mesh.onAfterShadow = () => (mesh.count = inView);
      return mesh;
    });
    if (pictured) {
      kind.picture = photographPlant(renderer, plant, snow);
      const geometry = new PlaneGeometry(plant.radius * 2, plant.height).translate(0, plant.height / 2, 0);
      kind.far = new InstancedMesh(geometry, plantMaterial(kind.picture.texture, { snow, facing: true, fade: { ...fade, comes: true } }), count);
      kind.far.instanceMatrix.setUsage(DynamicDrawUsage);
    }
    for (const mesh of [...kind.near, ...(kind.far ? [kind.far] : [])]) {
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.add(mesh);
    }
    return kind;
  }
}

function copyMatrix(from: Float32Array, i: number, to: Float32Array, j: number): void {
  for (let k = 0; k < 16; k++) to[j * 16 + k] = from[i * 16 + k]!;
}

function show(mesh: InstancedMesh, count: number, used = count): void {
  mesh.count = count;
  mesh.visible = used > 0;
  mesh.instanceMatrix.clearUpdateRanges();
  mesh.instanceMatrix.addUpdateRange(0, used * 16);
  mesh.instanceMatrix.needsUpdate = true;
}
