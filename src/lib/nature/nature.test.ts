import { Color, type WebGLRenderer, PerspectiveCamera } from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { loadTestGltf } from '../../game/loadTestGltf';
import { Planting, type Spot } from './Planting';
import { plantsIn, type PlantModel } from './plantModels';
import { scatter } from './scatter';

const FILES = ['spruce', 'pine', 'birch', 'bushes', 'deadwood', 'rocks', 'ice'];
let models: Map<string, PlantModel>;

/** Enough of a renderer to take pictures that nobody looks at. */
const renderer = {
  getRenderTarget: () => null, setRenderTarget: vi.fn(), getClearColor: () => new Color(), getClearAlpha: () => 1,
  setClearColor: vi.fn(), clear: vi.fn(), render: vi.fn(),
} as unknown as WebGLRenderer;

beforeAll(async () => {
  const files = await Promise.all(FILES.map(loadTestGltf));
  models = new Map(files.flatMap((file) => plantsIn(file.scene)).map((plant) => [plant.name, plant]));
});

describe('plant models', () => {
  it('stand on the ground, around the middle, with few triangles', () => {
    expect(models.size).toBe(28);
    for (const { name, parts, height, radius } of models.values()) {
      const triangles = parts.reduce((sum, { geometry }) => sum + geometry.index!.count / 3, 0);
      expect(triangles, name).toBeLessThan(1500);
      expect(radius, name).toBeLessThan(7);
      const low = Math.min(...parts.map(({ geometry }) => geometry.boundingBox!.min.y));
      if (!name.startsWith('ic')) expect([height > 0.2, low <= 0], name).toEqual([true, true]);
    }
  });

  it('have pictures of twigs on the trees and bushes only', () => {
    for (const { name, parts } of models.values()) {
      expect(parts.some((part) => part.cutOut), name).toBe(/^(spruce|pine|birch|juniper|scrub|heather|grass)/.test(name));
    }
  });
});

describe('scatter', () => {
  it('gives the same uneven spots for the same seed', () => {
    const run = (seed: number) => {
      const found: [number, number][] = [];
      scatter({ minX: 0, maxX: 50, minZ: 0, maxZ: 50 }, 5, seed, (x, z) => found.push([x, z]));
      return found;
    };
    expect(run(1)).toEqual(run(1));
    expect(run(1)).not.toEqual(run(2));
    expect(run(1)).toHaveLength(100);
    expect(run(1).every(([x, z]) => x >= 0 && x < 55 && z >= 0 && z < 55)).toBe(true);
  });
});

describe('Planting', () => {
  const row = (name: string): Spot[] => Array.from({ length: 101 }, (_, i) => ({ name, x: i * 10, y: 0, z: 0 }));
  const plant = (name: string) => new Planting({ models, renderer, snow: { value: 1 }, pictureFrom: 60 }, row(name));

  const cameraAt = (x: number, way: number) => {
    const camera = new PerspectiveCamera(60, 16 / 9);
    camera.position.set(x, 1.7, 0);
    camera.lookAt(x + way, 1.7, 0);
    camera.updateMatrixWorld();
    return camera;
  };

  it('draws every tree in view once, or twice where it changes over', () => {
    const wood = plant('spruce-1');
    for (const [x, way] of [[0, 1], [1000, -1]] as const) {
      wood.update(cameraAt(x, way));
      const { near, far } = wood.drawn;
      expect(near + far).toBeGreaterThanOrEqual(101);
      expect(near + far).toBeLessThan(107);
      expect(near).toBeLessThan(17);
    }
    // Half of them are behind you here, and turning round shows those
    wood.update(cameraAt(500, 1));
    const ahead = wood.drawn.near + wood.drawn.far;
    expect(ahead).toBeGreaterThanOrEqual(51);
    expect(ahead).toBeLessThan(57);
    wood.update(cameraAt(500, -1));
    expect(wood.drawn.near + wood.drawn.far).toBe(ahead);
    wood.dispose();
  });

  it('leaves out small things far away, and has no pictures of rocks', () => {
    const rocks = plant('rock-1');
    rocks.update(cameraAt(0, 1));
    expect(rocks.drawn).toEqual({ near: 3, far: 0 });
    rocks.dispose();
  });

  it('refuses a plant it does not have', () => {
    expect(() => plant('palm')).toThrow('palm');
  });

  it('sorts a whole valley quickly', () => {
    const spots: Spot[] = Array.from({ length: 50_000 }, (_, i) => ({ name: i % 2 ? 'spruce-1' : 'pine-1', x: (i % 250) * 8, y: 0, z: Math.floor(i / 250) * 8 }));
    const valley = new Planting({ models, renderer, snow: { value: 1 } }, spots);
    const started = performance.now();
    for (let i = 0; i < 20; i++) valley.update(cameraAt(i * 10, 1));
    const each = (performance.now() - started) / 20;
    expect(each).toBeLessThan(30);
    valley.dispose();
  });
});
