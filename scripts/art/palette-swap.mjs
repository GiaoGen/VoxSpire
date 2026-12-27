import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { hexToRgb, rgbToHex, L5_SWAP_MAPS } from './palette-data.mjs';

const ROOT = process.cwd();
const SRC_PATH = path.join(ROOT, 'public/assets/bg/l4_cloud.png');
const BG_DIR = path.join(ROOT, 'public/assets/bg');

function main() {
  if (!fs.existsSync(SRC_PATH)) {
    console.log('[skip] palette-swap: public/assets/bg/l4_cloud.png not generated yet.');
    return;
  }

  const srcPng = PNG.sync.read(fs.readFileSync(SRC_PATH));
  for (const [variantId, swapTable] of Object.entries(L5_SWAP_MAPS)) {
    const outPng = new PNG({ width: srcPng.width, height: srcPng.height });
    const rgbMap = new Map(
      Object.entries(swapTable).map(([k, v]) => [k.toUpperCase(), hexToRgb(v)])
    );

    for (let i = 0; i < srcPng.data.length; i += 4) {
      const a = srcPng.data[i + 3];
      if (a === 0) {
        outPng.data[i + 3] = 0;
        continue;
      }
      const hex = rgbToHex(srcPng.data[i], srcPng.data[i + 1], srcPng.data[i + 2]);
      const mapped = rgbMap.get(hex);
      if (mapped) {
        outPng.data[i] = mapped[0];
        outPng.data[i + 1] = mapped[1];
        outPng.data[i + 2] = mapped[2];
      } else {
        outPng.data[i] = srcPng.data[i];
        outPng.data[i + 1] = srcPng.data[i + 1];
        outPng.data[i + 2] = srcPng.data[i + 2];
      }
      outPng.data[i + 3] = 255;
    }

    const outPath = path.join(BG_DIR, `${variantId}.png`);
    fs.writeFileSync(outPath, PNG.sync.write(outPng));
    console.log(`[ok] palette-swap -> public/assets/bg/${variantId}.png`);
  }
}

main();
