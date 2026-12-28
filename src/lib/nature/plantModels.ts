import {
  Box3, HemisphereLight, LinearMipmapLinearFilter, Mesh, OrthographicCamera, Scene, SRGBColorSpace, WebGLRenderTarget,
  Color, type BufferGeometry, type MeshLambertMaterial, type Object3D, type Texture, type WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { plantMaterial } from './plantMaterial';

export interface PlantModel {
  name: string;
  parts: { geometry: BufferGeometry; map: Texture | null; cutOut: boolean }[];
  /** From the foot up, and from the middle outwards, in metres. */
  height: number;
  radius: number;
}

/** Splits a file into the plants standing side by side in it, each with its foot at 0, 0, 0. */
export function plantsIn(root: Object3D): PlantModel[] {
  return root.children.map((object) => {
    const parts: PlantModel['parts'] = [];
    object.traverse((child) => {
      if (!(child instanceof Mesh)) return;
      const { map = null, alphaTest, transparent } = child.material as MeshLambertMaterial;
      parts.push({ geometry: child.geometry, map, cutOut: transparent || alphaTest > 0 });
    });
    const box = new Box3();
    for (const { geometry } of parts) {
      geometry.computeBoundingBox();
      box.union(geometry.boundingBox!);
    }
    return { name: object.name, parts, height: box.max.y, radius: Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z) };
  });
}

/** Loads the files and returns every plant in them by name. */
export async function loadPlants(urls: readonly string[]): Promise<Map<string, PlantModel>> {
  const files = await Promise.all(urls.map((url) => new GLTFLoader().loadAsync(url)));
  return new Map(files.flatMap((file) => plantsIn(file.scene)).map((plant) => [plant.name, plant]));
}

export function disposePlants(plants: Iterable<PlantModel>): void {
  for (const { parts } of plants) {
    for (const { geometry, map } of parts) {
      geometry.dispose();
      map?.dispose();
    }
  }
}

/** Takes a picture of a plant from the side, to stand in for it far away. Pass the last one to take it again. */
export function photographPlant(
  renderer: WebGLRenderer, plant: PlantModel, snow: { value: number },
  target = new WebGLRenderTarget(256, 512, { samples: 4, generateMipmaps: true, minFilter: LinearMipmapLinearFilter }),
): WebGLRenderTarget {
  target.texture.colorSpace = SRGBColorSpace;
  const scene = new Scene();
  scene.add(new HemisphereLight(0xffffff, 0x9298a2, Math.PI));
  const materials = plant.parts.map(({ geometry, map, cutOut }) => {
    const material = plantMaterial(map, { snow, cutOut, photo: true });
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return material;
  });
  const { radius, height } = plant;
  const camera = new OrthographicCamera(-radius, radius, height / 2, -height / 2, 1, 1000);
  camera.position.set(0, height / 2, 500); // from far off, so that it isn't seen from below
  const before = { target: renderer.getRenderTarget(), color: renderer.getClearColor(new Color()), alpha: renderer.getClearAlpha() };
  renderer.setRenderTarget(target);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.render(scene, camera);
  renderer.setRenderTarget(before.target);
  renderer.setClearColor(before.color, before.alpha);
  for (const material of materials) material.dispose();
  return target;
}
