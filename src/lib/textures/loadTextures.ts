import { NoColorSpace, RepeatWrapping, SRGBColorSpace, TextureLoader, type Texture } from 'three';

/**
 * Loads repeating textures. Give each a short name: `{ brick: 'assets/textures/brick.jpg' }`. Those named in `plain`
 * hold numbers and not colours, such as fine grain.
 */
export async function loadTextures<Name extends string>(urls: Record<Name, string>, plain: readonly Name[] = []): Promise<Record<Name, Texture>> {
  const loader = new TextureLoader();
  const loaded = await Promise.all((Object.entries(urls) as [Name, string][]).map(async ([name, url]) => {
    const texture = await loader.loadAsync(url);
    texture.colorSpace = plain.includes(name) ? NoColorSpace : SRGBColorSpace;
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.anisotropy = 8;
    return [name, texture] as const;
  }));
  return Object.fromEntries(loaded) as Record<Name, Texture>;
}
