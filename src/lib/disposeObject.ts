import { Texture, type BufferGeometry, type Material, type Object3D } from 'three';

/**
 * Frees the GPU resources of an object and all its descendants, and removes it
 * from its parent. Do not use it on objects whose geometry, materials or
 * textures are still used elsewhere. Textures held in shader uniforms are not
 * found; dispose those yourself.
 */
export function disposeObject(root: Object3D): void {
  const resources = new Set<{ dispose(): void }>();

  root.traverse((object) => {
    const { geometry, material } = object as Object3D & {
      geometry?: BufferGeometry;
      material?: Material | Material[];
    };
    if (geometry) resources.add(geometry);
    for (const entry of material ? [material].flat() : []) {
      resources.add(entry);
      for (const value of Object.values(entry)) {
        if (value instanceof Texture) resources.add(value);
      }
    }
    // Lights (shadow maps), InstancedMesh, SkinnedMesh skeletons etc.
    if ('dispose' in object && typeof object.dispose === 'function') {
      resources.add(object as unknown as { dispose(): void });
    }
  });

  for (const resource of resources) resource.dispose();
  root.removeFromParent();
}
