import { beforeAll, describe, expect, it } from 'vitest';
import { plantObstacles } from '@lib/nature/plantObstacles';
import { plantsIn, type PlantModel } from '@lib/nature/plantModels';
import { loadTestGltf } from '../loadTestGltf';
import { BUSH_SPEED, plantRule } from './plantRules';

let models: Map<string, PlantModel>;
beforeAll(async () => {
  const files = await Promise.all(['spruce', 'pine', 'birch', 'bushes', 'deadwood', 'rocks'].map(loadTestGltf));
  models = new Map(files.flatMap((file) => plantsIn(file.scene)).map((plant) => [plant.name, plant]));
});

/** What stands in the way of a plant made this tall, on flat ground. */
const grown = (name: string, height: number) =>
  plantObstacles([{ name, x: 0, y: 0, z: 0, size: height / models.get(name)!.height }], models, { heightAt: () => 0 }, plantRule, BUSH_SPEED);
const kind = (name: string, height: number) => {
  const found = grown(name, height);
  return found.length === 0 ? 'free' : found[0]!.slowsTo ? 'slow' : 'solid';
};

describe('what gets in the way', () => {
  it.each([
    ['spruce-3', 1.4, 1.6, 2.6], ['pine-3', 1.4, 1.6, 2.6], ['birch-3', 1.4, 1.6, 2.6], ['juniper-2', 0.5, 0.7, 1.9],
  ])('%s lets people through, slows them, then stops them as it grows', (name, free, slow, solid) => {
    expect([free, slow, solid].map((height) => kind(name, height))).toEqual(['free', 'slow', 'solid']);
  });

  it('never stops anyone at a bare thicket, heather or grass', () => {
    expect([0.7, 0.9, 4].map((height) => kind('scrub-1', height))).toEqual(['free', 'slow', 'slow']);
    expect(kind('heather-1', 3) + kind('grass-1', 3)).toBe('freefree');
  });

  it('stops people at rocks over 40 cm', () => {
    expect([0.35, 0.45].map((height) => kind('rock-2', height))).toEqual(['free', 'solid']);
  });

  it('makes only the trunk of a tree solid', () => {
    for (const name of ['spruce-1', 'spruce-2', 'pine-1', 'pine-2', 'birch-1', 'snag-1']) {
      const [trunk, ...more] = grown(name, models.get(name)!.height);
      expect(more, name).toEqual([]);
      expect(trunk!.radius, name).toBeGreaterThan(0.07);
      expect(trunk!.radius, name).toBeLessThan(0.35);
    }
    expect(grown('birch-2', 5)[0]!.radius).toBeLessThan(0.8);
  });

  it('covers a log from end to end without gaps, turned as it lies, and low enough to jump', () => {
    const log = plantObstacles([{ name: 'log-1', x: 10, y: 0, z: 5, turn: Math.PI / 2 }], models, { heightAt: () => 0 }, plantRule, BUSH_SPEED);
    const along = log.map(({ z }) => z).sort((a, b) => a - b);
    expect(along.at(-1)! - along[0]!).toBeGreaterThan(5.5);
    for (let i = 1; i < along.length; i++) expect(along[i]! - along[i - 1]!).toBeLessThan(0.6);
    for (const { x, radius, top } of log) {
      expect(Math.abs(x - 10)).toBeLessThan(0.1);
      expect([radius < 0.25, top < 0.5]).toEqual([true, true]);
    }
  });

  it('covers rocks and cliffs about as wide as they are', () => {
    for (const name of ['rock-3', 'rock-4', 'cliff-1', 'cliff-2']) {
      const plant = models.get(name)!;
      const reach = Math.max(...grown(name, plant.height).map(({ x, z, radius }) => Math.hypot(x, z) + radius));
      expect(reach, name).toBeGreaterThan(plant.radius * 0.6);
      expect(reach, name).toBeLessThan(plant.radius * 1.15);
    }
  });
});
