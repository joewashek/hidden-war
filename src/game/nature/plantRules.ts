import type { PlantRule } from '@lib/nature/plantObstacles';

/** Speed left while pushing through a bush or a small tree. */
export const BUSH_SPEED = 0.5;

const TREE: PlantRule = { slowsFrom: 1.5, solidFrom: 2.5, solid: 'trunk' };
const ROCK: PlantRule = { solidFrom: 0.4, solid: 'body' };

/** What gets in the player's way, by the kind of plant: its name without the number. Anything not listed never does. */
const RULES: Readonly<Record<string, PlantRule>> = {
  spruce: TREE,
  pine: TREE,
  birch: TREE,
  snag: TREE,
  juniper: { slowsFrom: 0.6, solidFrom: 1.8, solid: 'core' },
  scrub: { slowsFrom: 0.8 },
  rock: ROCK,
  cliff: ROCK,
  stump: ROCK,
  log: { ...ROCK, width: 0.36, top: 0.37 }, // the trunk, without the broken branches
};

/** Whether the player's eyes have to be kept out of its wood or stone as drawn, which can lean out over what stops the body. */
export const blocksView = (name: string): boolean => /^(body|trunk)$/.test(plantRule(name)?.solid ?? '');

export const plantRule = (name: string): PlantRule | undefined => RULES[name.replace(/-\d+$/, '')];
