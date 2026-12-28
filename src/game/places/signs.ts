import { BoxGeometry, CanvasTexture, Mesh, MeshLambertMaterial, SRGBColorSpace } from 'three';

// Enamel signs. The words are ordinary warnings in Norwegian and German; the wording, look and places are our own and
// not copied from a photo of Vemork.
export const SIGNS = {
  'high-voltage': { lines: ['HØYSPENNING', 'LIVSFARE'], bolt: true, ground: '#b9a24a', ink: '#17150f', width: 0.5, height: 0.36 },
  'no-entry': { lines: ['ADGANG', 'FORBUDT'], bolt: false, ground: '#c9c6bb', ink: '#7d1c18', width: 0.55, height: 0.32 },
  'no-entry-german': { lines: ['BETRETEN', 'VERBOTEN'], bolt: false, ground: '#c9c6bb', ink: '#17150f', width: 0.6, height: 0.36 },
} as const;
export type SignName = keyof typeof SIGNS;

/** A sign whose back is at z = 0 and whose front faces +z. Dispose of it like any other mesh. */
export function createSign(name: SignName): Mesh {
  const { lines, bolt, ground, ink, width, height } = SIGNS[name];
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = Math.round((256 * height) / width);
  const pen = canvas.getContext('2d')!;
  const { width: w, height: h } = canvas;
  pen.fillStyle = ground;
  pen.fillRect(0, 0, w, h);
  pen.strokeStyle = pen.fillStyle = ink;
  pen.lineWidth = 5;
  pen.strokeRect(9, 9, w - 18, h - 18);
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  const top = bolt ? h * 0.46 : 0;
  const row = (h - top - (bolt ? 14 : 28)) / lines.length;
  pen.font = `bold ${Math.round(row * 0.8)}px "Arial Narrow", Arial, sans-serif`;
  lines.forEach((line, i) => pen.fillText(line, w / 2, (bolt ? top : 14) + row * (i + 0.54), w - 40));
  if (bolt) {
    pen.fillStyle = '#7d1c18';
    pen.beginPath();
    for (const [x, y] of [[0.53, 0.09], [0.43, 0.29], [0.5, 0.28], [0.44, 0.46], [0.58, 0.23], [0.51, 0.24], [0.58, 0.09]] as const) pen.lineTo(x * w, y * h);
    pen.fill();
  }
  // Chipped at the edges and around the screws, with rust running down. The same every time.
  let seed = name.length * 97;
  const dice = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const chip = (x: number, y: number, size: number) => {
    for (let k = 0; k < 7; k++) {
      pen.fillStyle = k < 3 ? 'rgba(92,48,24,0.75)' : 'rgba(38,24,17,0.9)';
      pen.beginPath();
      pen.arc(x + (dice() - 0.5) * size * 1.6, y + (dice() - 0.5) * size * 1.6, size * (0.3 + dice() * 0.5) * (k < 3 ? 1.4 : 0.8), 0, 7);
      pen.fill();
    }
    const run = pen.createLinearGradient(0, y, 0, y + size * 9);
    run.addColorStop(0, 'rgba(96,52,26,0.55)');
    run.addColorStop(1, 'rgba(96,52,26,0)');
    pen.fillStyle = run;
    pen.fillRect(x - size * 0.4, y, size * 0.8, size * 9);
  };
  for (const [x, y] of [[0.045, 0.07], [0.955, 0.07], [0.045, 0.93], [0.955, 0.93]] as const) chip(x * w, y * h, 5);
  for (let i = 0; i < 6; i++) chip(dice() < 0.5 ? dice() * w : Math.round(dice()) * w, Math.round(dice()) * h, 3 + dice() * 5);
  const shade = pen.createLinearGradient(0, 0, 0, h);
  shade.addColorStop(0, 'rgba(20,22,24,0.30)');
  shade.addColorStop(0.3, 'rgba(20,22,24,0.05)');
  shade.addColorStop(1, 'rgba(20,22,24,0.22)');
  pen.fillStyle = shade;
  pen.fillRect(0, 0, w, h);

  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  const face = new MeshLambertMaterial({ map });
  const edge = new MeshLambertMaterial({ color: 0x2a221c });
  const sign = new Mesh(new BoxGeometry(width, height, 0.008).translate(0, 0, 0.012), [edge, edge, edge, edge, face, edge]);
  sign.castShadow = sign.receiveShadow = true;
  sign.name = name;
  return sign;
}
