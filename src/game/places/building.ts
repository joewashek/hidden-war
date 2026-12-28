import { CylinderGeometry, Group, Mesh, type BufferGeometry, type Material } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { block } from '@lib/models/block';

/** Joins shapes into one mesh with shadows, and disposes of them. */
export function joined(parts: BufferGeometry[], material: Material): Mesh {
  const result = new Mesh(mergeGeometries(parts.map((part) => (part.index ? part.toNonIndexed() : part))), material);
  parts.forEach((part) => part.dispose());
  result.castShadow = result.receiveShadow = true;
  return result;
}

export interface FacadeOptions {
  length: number;
  height: number;
  /** Metres from the middle of one bay to the next. */
  bay: number;
  /** Lower edge of the windows on each floor. */
  sills: readonly number[];
  window: { width: number; height: number };
  /** A bay, counted from 0, with an opening in the ground floor instead of a window. */
  door?: { bay: number; width: number; height: number };
  /** Holes right through the wall into a room behind it, in the middle of a bay and instead of its lower window. */
  openings?: readonly { bay: number; width: number; from: number; to: number }[];
  materials: Record<'wall' | 'plinth' | 'frame' | 'glass', Material>;
}

/** Depth of the outer skin of the wall, in which the windows sit, and of the pillars. */
export const SKIN = 0.2;
export const PILLAR = 0.34;

/** A concrete factory wall with pillars and steel windows. x runs along it from 0, and it faces +z. */
export function facade({ length, height, bay, sills, window, door, openings = [], materials }: FacadeOptions): Group {
  const wall: BufferGeometry[] = [];
  const plinth: BufferGeometry[] = [];
  const frame: BufferGeometry[] = [];
  const glass: BufferGeometry[] = [];
  for (let i = 0; i < Math.round(length / bay); i++) {
    const middle = (i + 0.5) * bay;
    const here = door?.bay === i ? door : undefined;
    const hole = openings.find((one) => one.bay === i);
    const [start, end] = [i * bay, (i + 1) * bay];
    if (hole) {
      const [a, b] = [middle - hole.width / 2, middle + hole.width / 2];
      wall.push(block([start, a], [0, height], [-0.3, 0]), block([b, end], [0, height], [-0.3, 0]), block([a, b], [hole.to, height], [-0.3, 0]));
      if (hole.from > 0) wall.push(block([a, b], [0, hole.from], [-0.3, SKIN]));
    } else wall.push(block([start, end], [0, height], [-0.3, 0]));
    const [left, right] = [middle - window.width / 2, middle + window.width / 2];
    // The skin around the windows
    let from = here ? here.height : hole ? hole.to : 0;
    if (hole) {
      const [a, b] = [middle - hole.width / 2, middle + hole.width / 2];
      wall.push(block([left, a], [0, from], [0, SKIN]), block([b, right], [0, from], [0, SKIN]));
      if (hole.from >= 0.6) plinth.push(block([start, end], [0, 0.6], [0, SKIN + 0.05]));
    } else if (here) {
      const [a, b] = [middle - here.width / 2, middle + here.width / 2];
      if (a > left) wall.push(block([left, a], [0, from], [0, SKIN]), block([b, right], [0, from], [0, SKIN]));
    } else {
      plinth.push(block([i * bay, (i + 1) * bay], [0, 0.6], [0, SKIN + 0.05]));
    }
    wall.push(block([i * bay, left], [0, height], [0, SKIN]), block([right, (i + 1) * bay], [0, height], [0, SKIN]));
    sills.forEach((sill, floor) => {
      if ((here || hole) && floor === 0) return;
      wall.push(block([left, right], [from, sill], [0, SKIN]), block([left - 0.1, right + 0.1], [sill - 0.09, sill], [0, SKIN + 0.1]));
      from = sill + window.height;
      const top = from;
      glass.push(block([left, right], [sill, top], [0, 0.03]));
      frame.push(
        block([left, left + 0.05], [sill, top], [0.03, 0.09]), block([right - 0.05, right], [sill, top], [0.03, 0.09]),
        block([left, right], [sill, sill + 0.05], [0.03, 0.09]), block([left, right], [top - 0.05, top], [0.03, 0.09]),
      );
      for (let k = 1; k < 4; k++) frame.push(block([left + (k * window.width) / 4 - 0.014, left + (k * window.width) / 4 + 0.014], [sill, top], [0.03, 0.07]));
      for (let k = 1; k < 4; k++) frame.push(block([left, right], [sill + (k * window.height) / 4 - 0.014, sill + (k * window.height) / 4 + 0.014], [0.03, 0.07]));
    });
    wall.push(block([left, right], [from, height], [0, SKIN]));
  }
  for (let x = 0; x <= length + 0.01; x += bay) {
    const at = Math.min(Math.max(x, 0.35), length - 0.35);
    wall.push(block([at - 0.35, at + 0.35], [0, height], [0, PILLAR]));
  }
  wall.push(block([0, length], [height, height + 0.5], [-0.3, 0.5]));
  const group = new Group();
  group.add(joined(wall, materials.wall), joined(frame, materials.frame), joined(glass, materials.glass));
  if (plinth.length > 0) group.add(joined(plinth, materials.plinth));
  return group;
}

/** A riveted steel door leaf. Its hinge is at x = 0 and it reaches towards `side`. */
export function steelLeaf(width: number, height: number, side: 1 | -1, materials: Record<'plate' | 'band', Material>): Group {
  const span = (a: number, b: number) => (side === 1 ? [a, b] as const : [-b, -a] as const);
  const plate = [block(span(0, width - 0.006), [0, height], [-0.02, 0.02])];
  const band: BufferGeometry[] = [];
  const rivet = (x: number, y: number) => band.push(new CylinderGeometry(0.008, 0.012, 0.008, 6).rotateX(Math.PI / 2).translate(side * x, y, 0.036));
  for (const y of [0.02, height / 3, (2 * height) / 3, height - 0.1]) {
    band.push(block(span(0.005, width - 0.01), [y, y + 0.08], [0.02, 0.032]));
    for (let k = 0; k < 7; k++) rivet(0.06 + (k * (width - 0.12)) / 6, y + 0.04);
  }
  for (const x of [0.005, width - 0.075]) {
    band.push(block(span(x, x + 0.065), [0.02, height - 0.02], [0.02, 0.031]));
    for (let k = 1; k < 12; k++) rivet(x + 0.032, (k * height) / 12);
  }
  band.push(block(span(width - 0.16, width - 0.135), [height * 0.4, height * 0.5], [0.05, 0.07]));
  for (const y of [0.405, 0.485]) band.push(block(span(width - 0.158, width - 0.138), [height * y, height * y + 0.02], [0.02, 0.06]));
  const leaf = new Group();
  leaf.add(joined(plate, materials.plate), joined(band, materials.band));
  return leaf;
}
