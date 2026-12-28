import type { Material, Texture } from 'three';
import { surface, type SurfaceOptions } from '@lib/render/surface';
import { loadTextures } from '@lib/textures/loadTextures';

// Made from photos by tools/build-textures.py. Sources are in CREDITS.md.
const FILES = {
  snow: 'snow.jpg', rock: 'rock.webp', 'rock-lichen': 'rock-lichen.webp', 'concrete-boards': 'concrete-boards.jpg', 'concrete-dirty': 'concrete-dirty.jpg',
  'concrete-floor': 'concrete-floor.jpg', brick: 'brick.jpg', planks: 'planks.jpg', timber: 'timber.jpg', 'metal-rusty': 'metal-rusty.jpg',
  'metal-painted': 'metal-painted.jpg', corrugated: 'corrugated.jpg', plaster: 'plaster.jpg', ice: 'ice.jpg', detail: 'detail.jpg', decals: 'decals.webp',
} as const;
export type PictureName = keyof typeof FILES;
export type Pictures = Record<PictureName, Texture>;

/** Metres that each picture covers. */
export const PICTURE_SIZE: Record<Exclude<PictureName, 'detail' | 'decals'>, number> = {
  snow: 2.6, rock: 2.4, 'rock-lichen': 2.4, 'concrete-boards': 2.4, 'concrete-dirty': 3, 'concrete-floor': 3, brick: 1, planks: 1.6, timber: 0.8,
  'metal-rusty': 2, 'metal-painted': 1, corrugated: 1.1, plaster: 3, ice: 1.6,
};

export function loadPictures(): Promise<Pictures> {
  const urls = Object.fromEntries(Object.entries(FILES).map(([name, file]) => [name, `assets/textures/${file}`])) as Record<PictureName, string>;
  return loadTextures<PictureName>(urls, ['detail']);
}

/** Makes materials from the pictures, all with grain and the same snow, and disposes of the lot. For shapes with coordinates in metres. */
export class Finishes {
  readonly pictures: Pictures;
  readonly snow: { value: number };
  private readonly made: Material[] = [];

  constructor(pictures: Pictures, snow = { value: 0 }) {
    this.pictures = pictures;
    this.snow = snow;
  }

  static async load(snow?: { value: number }): Promise<Finishes> {
    return new Finishes(await loadPictures(), snow);
  }

  of(name: keyof typeof PICTURE_SIZE, options: Partial<SurfaceOptions> & { bare?: boolean } = {}): Material {
    const { bare = false, ...rest } = options;
    const size = PICTURE_SIZE[name];
    const material = surface({
      map: this.pictures[name], size, detail: this.pictures.detail, detailRepeat: size / 0.4, snow: bare ? undefined : this.snow, ...rest,
    });
    this.made.push(material);
    return material;
  }

  dispose(): void {
    for (const thing of [...this.made, ...Object.values(this.pictures)]) thing.dispose();
  }
}
