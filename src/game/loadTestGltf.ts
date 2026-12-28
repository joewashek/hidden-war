import { readFileSync } from 'node:fs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/** A real model, without its pictures, which need a browser. */
export async function loadTestGltf(name: string) {
  const file = readFileSync(`public/assets/models/${name}.glb`);
  const length = file.readUInt32LE(12);
  const json = JSON.parse(file.subarray(20, 20 + length).toString());
  delete json.images;
  delete json.textures;
  for (const material of json.materials ?? []) delete material.pbrMetallicRoughness?.baseColorTexture;
  let text = JSON.stringify(json);
  text += ' '.repeat((4 - (Buffer.byteLength(text) % 4)) % 4);
  const head = Buffer.alloc(20);
  file.copy(head, 0, 0, 20);
  head.writeUInt32LE(20 + Buffer.byteLength(text) + file.length - 20 - length, 8);
  head.writeUInt32LE(Buffer.byteLength(text), 12);
  const smaller = new Uint8Array(Buffer.concat([head, Buffer.from(text), file.subarray(20 + length)]));
  return new GLTFLoader().parseAsync(smaller.buffer, '');
}
