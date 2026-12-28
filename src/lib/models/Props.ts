import { Group, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3, type BufferGeometry, type Material, type MeshLambertMaterial, type Object3D, type Texture } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { surface } from '../render/surface';

export interface PropSpot {
  x: number;
  y: number;
  z: number;
  /** Radians around the vertical. */
  turn?: number;
  /** Or any direction, such as from `aim`. */
  facing?: Quaternion;
  size?: number;
  /** Stretches it along its own x, for pipes. */
  long?: number;
}

const UP = new Vector3(0, 1, 0);

/** Turns a thing so that its x points along `along` and its y along `up`. These must be square to each other. */
export function aim(along: Vector3, up: Vector3): Quaternion {
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(along, up, along.clone().cross(up)));
}

export interface PropsOptions {
  /** Fine grain for close up. */
  detail?: Texture;
  /** How much snow lies on them, 0 to 1. Shared. */
  snow?: { value: number };
}

/**
 * Things standing around, from files where each may hold several side by side. All copies share shapes and pictures,
 * so dispose of this only when the copies are gone.
 */
export class Props {
  private readonly things = new Map<string, Object3D>();
  private readonly shapes = new Set<BufferGeometry>();
  private readonly pictures = new Set<Texture>();
  private readonly materials = new Set<Material>();

  static async load(urls: readonly string[], options: PropsOptions = {}): Promise<Props> {
    const files = await Promise.all(urls.map((url) => new GLTFLoader().loadAsync(url)));
    return new Props(files.map((file) => file.scene), options);
  }

  constructor(roots: readonly Object3D[], { detail, snow }: PropsOptions = {}) {
    for (const root of roots) {
      const made = new Map<Material, Material>();
      root.traverse((child) => {
        if (!(child instanceof Mesh)) return;
        const old = child.material as MeshLambertMaterial;
        let material = made.get(old);
        if (!material) {
          if (!old.map) throw new Error(`${child.name} has no picture`);
          material = surface({ map: old.map, detail, snow, patches: 0.12, detailStrength: 0.7 });
          made.set(old, material);
          old.dispose();
          this.pictures.add(old.map);
          this.materials.add(material);
        }
        child.material = material;
        child.castShadow = child.receiveShadow = true;
        this.shapes.add(child.geometry as BufferGeometry);
      });
      for (const thing of root.children) this.things.set(thing.name, thing);
    }
  }

  /** One copy, whose parts can be found by name and moved. */
  one(name: string, spot: PropSpot): Object3D {
    const copy = this.find(name).clone();
    matrixOf(spot).decompose(copy.position, copy.quaternion, copy.scale);
    return copy;
  }

  /** Many copies that stay where they are, drawn together. */
  many(name: string, spots: readonly PropSpot[]): Group {
    const thing = this.find(name);
    const group = new Group();
    group.name = name;
    const toThing = new Matrix4();
    thing.updateWorldMatrix(true, true);
    toThing.copy(thing.matrixWorld).invert();
    thing.traverse((part) => {
      if (!(part instanceof Mesh)) return;
      const within = toThing.clone().multiply(part.matrixWorld);
      const mesh = new InstancedMesh(part.geometry as BufferGeometry, part.material as Material, spots.length);
      spots.forEach((spot, i) => mesh.setMatrixAt(i, matrixOf(spot).multiply(within)));
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      group.add(mesh);
    });
    return group;
  }

  dispose(): void {
    for (const thing of [...this.shapes, ...this.pictures, ...this.materials]) thing.dispose();
  }

  private find(name: string): Object3D {
    const thing = this.things.get(name);
    if (!thing) throw new Error(`No prop called ${name}. There is: ${[...this.things.keys()].join(', ')}`);
    return thing;
  }
}

function matrixOf({ x, y, z, turn = 0, facing, size = 1, long = 1 }: PropSpot): Matrix4 {
  return new Matrix4().compose(new Vector3(x, y, z), facing ?? new Quaternion().setFromAxisAngle(UP, turn), new Vector3(size * long, size, size));
}
